import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { enqueueEmail } from '../jobs/queues/email.queue.js';
import { ClientDetails } from '../models/client-details.model.js';
import { PasswordResetToken } from '../models/password-reset-token.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';
import { generateClientPassword } from './client-invitation-password.service.js';
import { Quote } from '../models/quote.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { generateQuotePdf } from './quote-pdf.service.js';

const quoteDelivery = { model: Quote, field: 'quoteDelivery', template: 'client-quote', idField: 'quoteId' };
const inviteDelivery = { model: User, field: 'clientInvite', template: 'client-invitation', idField: 'userId' };
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'UTC' });
const pending = ['Pending', 'Sending'];
export const quoteDeliveryInProgress = (quote) => pending.includes(quote.quoteDelivery?.status);
export const pendingQuoteDelivery = (attempt = 1) => ({ status: 'Pending', attempt, updatedAt: new Date() });

async function enqueuePending({ model, field, template, idField }) {
  await model.updateMany({
    [`${field}.status`]: 'Sending', [`${field}.updatedAt`]: { $lt: new Date(Date.now() - 300_000) },
  }, { $set: { [`${field}.status`]: 'Needs review', [`${field}.reason`]: 'Provider outcome is unknown.' } });
  const records = await model.find({ [`${field}.status`]: 'Pending' })
    .select(`_id ${field}.attempt`).sort({ [`${field}.updatedAt`]: 1 }).limit(100).lean();
  for (const record of records) {
    const attempt = record[field].attempt;
    await enqueueEmail({ template, [idField]: String(record._id), attempt, idempotencyKey: `${template}-${record._id}-${attempt}` });
  }
}

export async function enqueuePendingClientEmails() {
  await Promise.all([enqueuePending(quoteDelivery), enqueuePending(inviteDelivery)]);
}

function brandedEmail(content) {
  const logo = escape(new URL('/logo.png', env.FRONTEND_ORIGIN).href);
  return `<div style="font-family:Arial,sans-serif;color:#282522"><div style="border-bottom:3px solid #df7847;padding:0 0 12px"><img src="${logo}" alt="Beltus logo" width="38" height="38" style="vertical-align:middle"> <strong>Beltus Software</strong></div>${content}<p>Regards,<br>Beltus Software</p></div>`;
}

async function findActiveClient(id) {
  const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
  if (!role) return null;
  return User.findOne({ _id: id, roles: role._id, isActive: true, deletedAt: null }).select('email employeeId firstName').lean();
}

async function quoteMessage(quote, client) {
  const pdf = await generateQuotePdf(quote);
  const link = escape(new URL('/login', env.FRONTEND_ORIGIN).href);
  return {
    to: client.email, subject: `Quote ${quote.quoteNumber}: ${quote.title}`,
    html: brandedEmail(`<p>Dear ${escape(quote.clientName)},</p><p>Your Beltus quote is attached as a PDF. You can also view it in the <a href="${link}">Client Portal</a>.</p>
      <p><strong>Client ID</strong> ${escape(client.employeeId)}<br><strong>Quote</strong> ${escape(quote.title)}<br><strong>Reference</strong> ${escape(quote.quoteNumber)}<br><strong>Quote date</strong> ${dateLabel.format(quote.createdDate)}<br><strong>Valid until</strong> ${dateLabel.format(quote.validUntil)}</p>`),
    attachments: [{ filename: `Beltus-${quote.quoteNumber}.pdf`, content: pdf, contentType: 'application/pdf' }],
  };
}

async function directInvitationMessage(client, attempt) {
  const login = new URL('/login', env.FRONTEND_ORIGIN);
  login.searchParams.set('type', 'client');
  const password = generateClientPassword(16);
  const provisioned = await User.updateOne({
    _id: client._id, email: client.email, isActive: true, deletedAt: null,
    'clientInvite.status': 'Sending', 'clientInvite.attempt': attempt, clientInvitePasswordPending: true,
  }, { $set: { passwordHash: await bcrypt.hash(password, 12) } });
  if (!provisioned.matchedCount) return null;
  await PasswordResetToken.deleteMany({ userId: client._id });
  await RefreshSession.updateMany({ userId: client._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

  return {
    to: client.email,
    subject: 'Your Beltus Client Portal sign-in details',
    html: brandedEmail(`<p>Dear ${escape(client.firstName)},</p><p>Your Client Portal account is ready.</p>
      <p><strong>Client ID</strong> ${escape(client.employeeId)}<br><strong>Registered email</strong> ${escape(client.email)}<br><strong>Password</strong> <code>${escape(password)}</code></p>
      <p><a href="${escape(login.href)}">Sign in to the Client Portal</a> with your Client ID or registered email and the password above. Keep these details private.</p>`),
  };
}

export async function deliverClientEmail(job, sendEmail) {
  const isQuote = job.template === 'client-quote';
  const { model, field, idField } = isQuote ? quoteDelivery : inviteDelivery;
  const id = job[idField];
  const attempt = job.attempt;
  const filter = { _id: id, [`${field}.attempt`]: attempt };
  // Registration is complete only after its client details record is saved.
  if (!isQuote && !(await ClientDetails.exists({ userId: id }))) throw new Error('Client registration details are not available.');
  const record = await model.findOneAndUpdate({ ...filter, [`${field}.status`]: 'Pending' }, {
    $set: { [`${field}.status`]: 'Sending', [`${field}.updatedAt`]: new Date() },
  }, { returnDocument: 'after' }).select(isQuote ? '' : '+clientInvite').lean();
  if (!record) return { delivered: false };

  const finish = async (status, reason) => {
    const now = new Date();
    await model.updateOne({ ...filter, [`${field}.status`]: 'Sending' }, {
      $set: { [`${field}.status`]: status, [`${field}.updatedAt`]: now, ...(reason && { [`${field}.reason`]: reason }), ...(isQuote && status === 'Sent' && { emailSentAt: now }) },
      ...(!isQuote && status === 'Sent' && { $unset: { clientInvitePasswordPending: '' } }),
    });
    return { delivered: status === 'Sent' };
  };
  let message;
  try {
    const client = await findActiveClient(isQuote ? record.clientId : id);
    if (!client || (isQuote && (record.clientEmail !== client.email || ['Draft', 'Cancelled'].includes(record.status)))) {
      return finish('Failed', 'The active client or registered email does not match this delivery.');
    }
    if (isQuote) message = await quoteMessage(record, client);
    else if (record.clientInvite?.passwordMode === 'direct') message = await directInvitationMessage(client, attempt);
    else return finish('Failed', 'This invitation uses the retired setup flow. Send new sign-in details from Clients.');
    if (!message) return finish('Failed', 'A password was already set or the client account changed.');
  } catch {
    return finish('Failed', 'The email or attachment could not be prepared.');
  }
  try {
    await sendEmail(message);
  } catch (error) {
    // Retrying an ambiguous provider response could send the same email twice.
    const rejected = /^Brevo rejected the email \(HTTP 4\d\d\)/.test(error.message) || /requires Brevo configuration/.test(error.message);
    return finish(rejected ? 'Failed' : 'Needs review', rejected ? 'Email provider rejected the request or is unavailable.' : 'Provider outcome is unknown.');
  }
  return finish('Sent');
}
