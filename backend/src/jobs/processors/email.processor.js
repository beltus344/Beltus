import { createHash, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { mailer } from '../../config/email.js';
import { User } from '../../models/user.model.js';
import { PasswordResetToken } from '../../models/password-reset-token.model.js';
import { deliverOfferLetter } from '../../services/offer-letter-delivery.service.js';
import { clientNotification, clientPasswordReset } from '../../services/client-email.js';
import { deliverClientEmail } from '../../services/client-quote-delivery.service.js';
import { deliverPayrollPayslip } from '../../services/payroll-delivery.service.js';
import { emailJobSchema } from '../queues/email.queue.js';

function requiredMailer() {
  if (!mailer) throw new Error('Email worker requires Brevo configuration.');
  return mailer;
}

export function createEmailProcessor({
  sendEmail = (message) => requiredMailer().sendMail(message),
  findUser = (id) => User.findOne({ _id: id, isActive: true, deletedAt: null }).populate('roles', 'name').lean(),
  findRecipient = (email) => User.findOne({ email, isActive: true, deletedAt: null })
    .select('roles firstName').populate('roles', 'name').lean(),
  saveResetToken = (record) => PasswordResetToken.create(record),
  clearResetTokens = (userId) => PasswordResetToken.deleteMany({ userId }),
  findEmployee, updateOfferLetterStatus,
} = {}) {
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
      const finalAttempt = (job.attemptsMade || 0) + 1 >= (job.opts?.attempts || 1);
      return deliverOfferLetter(data, sendEmail, { finalAttempt, findEmployee, updateOfferLetterStatus });
    }
    if (data.template === 'password-reset') {
      const user = await findUser(data.userId);
      // Do not reveal whether the account exists to a caller or in queue output.
      if (!user) return { delivered: false };
      const token = randomBytes(32).toString('hex');
      await clearResetTokens(user._id);
      await saveResetToken({
        userId: user._id,
        email: user.email,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      const resetUrl = new URL('/reset-password', env.FRONTEND_ORIGIN);
      resetUrl.searchParams.set('token', token);
      const client = user.roles?.some((role) => role.name === 'Client');
      await sendEmail(client ? clientPasswordReset(user, resetUrl) : {
        to: user.email,
        subject: 'Reset your Beltuz password',
        text: `Hello ${user.firstName},\n\nUse this link to reset your password within 15 minutes:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      });
      return { delivered: true };
    }

    // These older notification jobs carry an address but no account type.
    if (['welcome', 'project-update', 'invoice-notification'].includes(data.template)) {
      const recipient = await findRecipient(data.to);
      if (recipient?.roles?.some((role) => role.name === 'Client')) {
        await sendEmail(clientNotification({ ...data, firstName: recipient.firstName || data.firstName }));
        return { delivered: true };
      }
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
