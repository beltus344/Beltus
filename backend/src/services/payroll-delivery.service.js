import { hasFile, readFileBytes } from './private-file.service.js';
import { createHmac, randomInt } from 'node:crypto';
import { env } from '../config/env.js';
import { mailer } from '../config/email.js';
import { enqueueEmail } from '../jobs/queues/email.queue.js';
import { PayrollEmailVerification, PayrollItem } from '../models/payroll.model.js';
import { User } from '../models/user.model.js';
import { Role } from '../models/role.model.js';
import { audit, payrollError, transaction } from './payroll.service.js';

const systemActor = { id: 'payroll-worker', name: 'Beltus payroll worker', roles: ['System worker'] };
const hashCode = (userId, address, code) => createHmac('sha256', env.JWT_ACCESS_SECRET).update(JSON.stringify([userId, address, code])).digest('hex');

export async function requestPayrollCode(userId, address) {
  if (!mailer) throw payrollError(503, 'Verification email is unavailable.');
  const now = new Date();
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  try {
    await PayrollEmailVerification.findOneAndUpdate(
      { _id: userId, $or: [{ expiresAt: null }, { expiresAt: { $lte: new Date(now.getTime() + 9 * 60_000) } }] },
      { $set: { address, verifiedAt: null, codeHash: hashCode(userId, address, code), expiresAt: new Date(now.getTime() + 10 * 60_000), attempts: 0 } },
      { upsert: true },
    );
  } catch (error) {
    if (error.code === 11000) throw payrollError(429, 'Wait one minute before requesting a new code.');
    throw error;
  }
  try {
    await mailer.sendMail({ to: address, subject: 'Verify your Beltus payroll email', text: `Your Beltus Software payroll email verification code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.` });
  } catch {
    throw payrollError(503, 'Verification email could not be sent. Please try again shortly.');
  }
}

export async function verifyPayrollCode(userId, address, code) {
  const now = new Date();
  const usable = { _id: userId, address, expiresAt: { $gt: now }, attempts: { $lt: 5 }, verifiedAt: null };
  const verified = await PayrollEmailVerification.updateOne({ ...usable, codeHash: hashCode(userId, address, code) },
    { $set: { verifiedAt: now }, $unset: { codeHash: '', expiresAt: '' } });
  if (!verified.modifiedCount) {
    await PayrollEmailVerification.updateOne(usable, { $inc: { attempts: 1 } });
    throw payrollError(422, 'The verification code is invalid or has expired.');
  }
  await PayrollItem.updateMany({ employee: userId, 'delivery.status': 'Unverified', status: { $ne: 'Reversed' } }, {
    $set: { 'delivery.status': 'Pending', 'delivery.updatedAt': now }, $inc: { 'delivery.attempt': 1 },
  });
}

export async function enqueuePendingPayslips() {
  // A crashed worker may have already handed the email to Brevo. Never resend it automatically.
  await PayrollItem.updateMany({ 'delivery.status': 'Sending', 'delivery.updatedAt': { $lt: new Date(Date.now() - 300_000) } }, {
    $set: { 'delivery.status': 'Needs review', 'delivery.reason': 'Provider outcome is unknown.', 'delivery.updatedAt': new Date() },
  });
  const pending = await PayrollItem.find({ 'delivery.status': 'Pending', status: { $ne: 'Reversed' } })
    .select('_id delivery.attempt').sort({ 'delivery.updatedAt': 1 }).limit(100).lean();
  for (const item of pending) {
    await enqueueEmail({ template: 'payroll-payslip', payrollId: item._id, attempt: item.delivery.attempt,
      idempotencyKey: `payslip-${item._id}-${item.delivery.attempt}` });
  }
}

async function finishDelivery(item, status, address, reason) {
  await transaction(async (session) => {
    const now = new Date();
    const delivery = { status, attempt: item.delivery.attempt, address, reason, updatedAt: now, ...(status === 'Sent' && { sentAt: now }) };
    const result = await PayrollItem.updateOne({ _id: item._id, 'delivery.status': 'Sending', 'delivery.attempt': item.delivery.attempt },
      { $set: { delivery } }, { session });
    if (result.modifiedCount) await audit(systemActor, `payslip.email.${status.toLowerCase()}`, item._id, { status: 'Sending' },
      { status, employeeId: item.snapshot.employeeId, period: item.period, reason }, session);
  });
}

export async function deliverPayrollPayslip({ payrollId, attempt }, sendEmail) {
  const item = await PayrollItem.findOneAndUpdate({
    _id: payrollId, 'delivery.status': 'Pending', 'delivery.attempt': attempt, status: { $ne: 'Reversed' },
  }, { $set: { 'delivery.status': 'Sending', 'delivery.updatedAt': new Date() } }, { new: true }).select('+pdf +pdfFile');
  if (!item) return { delivered: false };
  const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  const user = employeeRole && await User.findOne({ _id: item.employee, isActive: true, deletedAt: null, roles: employeeRole._id }).select('email').lean();
  const verified = user && await PayrollEmailVerification.exists({ _id: user._id, address: user.email, verifiedAt: { $ne: null } });
  const available = hasFile(item, 'pdf');
  if (!available || !verified) {
    await finishDelivery(item, available ? 'Unverified' : 'Failed', undefined, available ? 'Employee must verify the registered email.' : 'Payslip unavailable.');
    if (available && user && await PayrollEmailVerification.exists({ _id: user._id, address: user.email, verifiedAt: { $ne: null } })) {
      await PayrollItem.updateOne({ _id: item._id, 'delivery.status': 'Unverified', 'delivery.attempt': attempt, status: { $ne: 'Reversed' } },
        { $set: { 'delivery.status': 'Pending', 'delivery.updatedAt': new Date() }, $inc: { 'delivery.attempt': 1 } });
    }
    return { delivered: false };
  }
  let pdf;
  try {
    pdf = await readFileBytes(item, 'pdf');
  } catch {
    await finishDelivery(item, 'Failed', undefined, 'Could not retrieve the payslip. Retry delivery.');
    return { delivered: false };
  }
  try {
    await sendEmail({
      to: user.email,
      subject: `Your Beltus Software payslip for ${item.period}`,
      text: `Hello ${item.snapshot.name},\n\nYour individual payslip for ${item.period} is attached. You can also access it in My Salary & Payslips in the Beltus Employee Portal.\n\nBeltus Software Payroll`,
      attachments: [{ filename: `Beltus-Payslip-${item.period}.pdf`, content: pdf, contentType: 'application/pdf' }],
    });
  } catch (error) {
    const rejected = /^Brevo rejected the email \(HTTP 4\d\d\)\.$/.test(error.message);
    await finishDelivery(item, rejected ? 'Failed' : 'Needs review', user.email, rejected ? 'Brevo rejected the request.' : 'Provider outcome is unknown.');
    return { delivered: false };
  }
  await finishDelivery(item, 'Sent', user.email);
  return { delivered: true };
}
