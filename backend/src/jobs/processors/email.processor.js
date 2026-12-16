import { createHash, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { mailer } from '../../config/email.js';
import { User } from '../../models/user.model.js';
import { PasswordResetToken } from '../../models/password-reset-token.model.js';
import { EmployeeDetails } from '../../models/employee-details.model.js';
import { offerLetterFilename } from '../../services/offer-letter.service.js';
import { deliverClientEmail } from '../../services/client-quote-delivery.service.js';
import { deliverPayrollPayslip } from '../../services/payroll-delivery.service.js';
import { emailJobSchema } from '../queues/email.queue.js';

function requiredMailer() {
  if (!mailer) throw new Error('Email worker requires Brevo configuration.');
  return mailer;
}

export function createEmailProcessor({ sendEmail = (message) => requiredMailer().sendMail(message), findUser = (id) => User.findOne({ _id: id, isActive: true, deletedAt: null }).lean(), saveResetToken = (record) => PasswordResetToken.create(record), clearResetTokens = (userId) => PasswordResetToken.deleteMany({ userId }), findEmployee = async (id) => {
  const user = await User.findOne({ _id: id, deletedAt: null, isActive: true }).lean();
  if (!user) return null;
  const profile = await EmployeeDetails.findOne({ userId: id }).select('+offerLetterPdf');
  return profile ? { user, profile } : null;
}, updateOfferLetterStatus = (userId, status, attempt) => EmployeeDetails.updateOne({ userId, 'offerLetterEmail.attempt': attempt, 'offerLetterEmail.status': { $ne: 'sent' } }, { $set: Object.fromEntries(Object.entries(status).map(([key, value]) => [`offerLetterEmail.${key}`, value])) }) } = {}) {
  return async function processEmail(job) {
    const data = emailJobSchema.parse(job.data);
    if (data.template === 'client-quote' || data.template === 'client-invitation' || data.template === 'employee-invitation') return deliverClientEmail(data, sendEmail);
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
      if (!data.attempt) return { delivered: false };
      const record = await findEmployee(data.userId);
      if (!record) {
        await updateOfferLetterStatus(data.userId, {
          status: 'failed', lastError: 'The employee account was unavailable for delivery.',
        }, data.attempt);
        return { delivered: false };
      }
      const { user, profile } = record;
      if (!profile?.offerLetter || !profile.offerLetterPdf?.length ||
          profile.offerLetterEmail?.attempt !== data.attempt || profile.offerLetterEmail.status === 'sent') {
        return { delivered: false };
      }
      const { fullName } = profile.offerLetter;
      try {
        await sendEmail({
          to: user.email,
          subject: `Official Offer Letter – ${fullName}`,
          text: `Dear ${fullName},\n\nPlease find your offer of employment from BELTUS INDIA PRIVATE LIMITED attached. You can also view and download the letter from your Employee Portal.\n\nPlease review and sign the letter to confirm your acceptance. We look forward to welcoming you.\n\nBest regards,\nHuman Resources\nBELTUS INDIA PRIVATE LIMITED`,
          attachments: [{ filename: offerLetterFilename(user.employeeId), content: Buffer.from(profile.offerLetterPdf), contentType: 'application/pdf' }],
        });
      } catch {
        const finalAttempt = (job.attemptsMade || 0) + 1 >= (job.opts?.attempts || 1);
        await updateOfferLetterStatus(data.userId, {
          status: finalAttempt ? 'failed' : 'pending',
          lastError: finalAttempt ? 'Offer letter email delivery failed. Retry from the employee profile.' : '',
        }, data.attempt);
        throw new Error('Offer letter email delivery failed.');
      }
      await updateOfferLetterStatus(data.userId, { status: 'sent', sentAt: new Date(), lastError: '' }, data.attempt);
      return { delivered: true };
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
