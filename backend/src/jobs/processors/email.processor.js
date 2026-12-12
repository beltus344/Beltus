import { createHash, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { mailer } from '../../config/email.js';
import { User } from '../../models/user.model.js';
import { PasswordResetToken } from '../../models/password-reset-token.model.js';
import { EmployeeDetails } from '../../models/employee-details.model.js';
import { generateOfferLetterPdf } from '../../services/offer-letter.service.js';
import { deliverClientEmail } from '../../services/client-quote-delivery.service.js';
import { deliverPayrollPayslip } from '../../services/payroll-delivery.service.js';
import { emailJobSchema } from '../queues/email.queue.js';

function requiredMailer() {
  if (!mailer) throw new Error('Email worker requires Brevo configuration.');
  return mailer;
}

export function createEmailProcessor({ sendEmail = (message) => requiredMailer().sendMail(message), findUser = (id) => User.findOne({ _id: id, isActive: true, deletedAt: null }).lean(), saveResetToken = (record) => PasswordResetToken.create(record), clearResetTokens = (userId) => PasswordResetToken.deleteMany({ userId }), findEmployee = async (id) => {
  const user = await User.findOne({ _id: id, deletedAt: null }).lean();
  if (!user) return null;
  const profile = await EmployeeDetails.findOne({ userId: id }).lean();
  return profile ? { user, profile } : null;
}, updateOfferLetterStatus = (userId, status) => EmployeeDetails.updateOne({ userId }, { $set: Object.fromEntries(Object.entries(status).map(([key, value]) => [`offerLetterEmail.${key}`, value])) }) } = {}) {
  return async function processEmail(job) {
    const data = emailJobSchema.parse(job.data);
    if (data.template === 'client-quote' || data.template === 'client-invitation') return deliverClientEmail(data, sendEmail);
    if (data.template === 'payroll-payslip') return deliverPayrollPayslip(data, sendEmail);
    if (data.template === 'employee-account-created') {
      const user = await findUser(data.userId);
      if (!user) return { delivered: false };

      const loginUrl = new URL('/login', env.FRONTEND_ORIGIN);
      await sendEmail({
        to: user.email,
        subject: 'Your Beltus Software employee account is ready',
        text: [
          `Hello ${user.firstName},`,
          'Your Beltus Software employee account has been created successfully.',
          `Employee ID: ${user.employeeId}`,
          `To sign in, open ${loginUrl} and select Employee. Use your employee ID or work email and the initial password shared by your administrator.`,
          'Beltus Software',
        ].join('\n\n'),
      });
      return { delivered: true };
    }
    if (data.template === 'employee-offer-letter') {
      const record = await findEmployee(data.userId);
      if (!record) {
        await updateOfferLetterStatus(data.userId, { status: 'failed', lastError: 'Employee details were not available for offer letter generation.', updatedAt: new Date() });
        return { delivered: false };
      }
      const { user, profile } = record;
      const employeeName = profile.name || `${user.firstName} ${user.lastName}`.trim();
      const designation = String(profile.details?.designation || '').trim();
      const salary = Number(profile.details?.basicSalary || 0);
      await updateOfferLetterStatus(data.userId, { status: 'pending', lastError: '', updatedAt: new Date() });
      try {
        if (!designation) throw new Error('Employee designation is required.');
        const pdf = await generateOfferLetterPdf({ name: employeeName, designation, monthlySalary: salary });
        await sendEmail({
          to: user.email,
          subject: `Official Offer Letter – ${employeeName}`,
          text: `Dear ${employeeName},\n\nCongratulations!\n\nWe are pleased to offer you the position of ${designation} at our organization.\n\nPlease find your official offer letter attached to this email. It contains the details of your designation, monthly salary, and other terms and conditions of employment.\n\nKindly review the offer letter.\n\nWe look forward to welcoming you to our team.\n\nBest Regards,\nHR Department`,
          attachments: [{ filename: `Beltuz-Offer-Letter-${String(user.employeeId || 'employee').replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`, content: pdf, contentType: 'application/pdf' }],
        });
        await updateOfferLetterStatus(data.userId, { status: 'sent', sentAt: new Date(), lastError: '', updatedAt: new Date() });
        return { delivered: true };
      } catch (error) {
        const finalAttempt = (job.attemptsMade || 0) + 1 >= (job.opts?.attempts || 1);
        await updateOfferLetterStatus(data.userId, { status: finalAttempt ? 'failed' : 'pending', lastError: finalAttempt ? 'Offer letter email delivery failed. Retry from the employee profile.' : '', updatedAt: new Date() });
        throw error;
      }
    }
    if (data.template === 'password-reset') {
      const user = await findUser(data.userId);
      // Do not reveal whether the account exists to a caller or in queue output.
      if (!user) return { delivered: false };
      const token = randomBytes(32).toString('hex');
      await clearResetTokens(user._id);
      await saveResetToken({
        userId: user._id,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      const resetUrl = new URL('/reset-password', env.FRONTEND_ORIGIN);
      resetUrl.searchParams.set('token', token);
      await sendEmail({
        to: user.email,
        subject: 'Reset your Beltuz password',
        text: `Hello ${user.firstName},\n\nUse this link to reset your password within 15 minutes:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      });
      return { delivered: true };
    }

    const name = data.firstName || 'there';
    let subject;
    let text;
    if (data.template === 'welcome' || data.template === 'employee-onboarding') {
      subject = data.template === 'welcome' ? 'Welcome to Beltuz' : 'Your Beltuz account is ready';
      const organization = data.organizationName ? ` at ${data.organizationName}` : '';
      text = `Hello ${name},\n\n${data.template === 'welcome' ? `Welcome to Beltuz${organization}.` : `You have been invited to join Beltuz${organization}.`} Please sign in to continue.`;
    } else {
      subject = data.subject;
      text = data.text;
    }
    await sendEmail({ to: data.to, subject, text });
    return { delivered: true };
  };
}
