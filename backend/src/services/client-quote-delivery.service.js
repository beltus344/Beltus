import bcrypt from 'bcrypt';
import { unconfirmedEmployeeEmail } from '../config/employee-email.mjs';
import { mailer } from '../config/email.js';
import { logger } from '../config/logger.js';
import { emailWorkerOnline, enqueueEmail } from '../jobs/queues/email.queue.js';
import { ClientDetails } from '../models/client-details.model.js';
import { revokePreviousAccess } from './account-access.service.js';
import { generateClientPassword } from './client-invitation-password.service.js';
import { Quote } from '../models/quote.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { generateQuotePdf } from './quote-pdf.service.js';
import { registeredBillingDetails } from './client-details.service.js';
import { snapshotPackages } from './billing-package.service.js';

const quoteDelivery = { model: Quote, field: 'quoteDelivery', template: 'client-quote', idField: 'quoteId' };
const inviteDelivery = { model: User, field: 'clientInvite', template: 'client-invitation', idField: 'userId', role: 'Client', details: ClientDetails, passwordLength: 16 };
const employeeInviteDelivery = { model: User, field: 'employeeInvite', template: 'employee-invitation', idField: 'userId', role: 'Employee', passwordLength: 8 };
const passwordPendingField = (field) => `${field}PasswordPending`;
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'UTC' });
const emailLogoUrl = 'https://beltus.in/logo.png';
export const clientLoginUrl = 'https://beltus.in/login?type=client';
const pending = ['Pending', 'Sending'];
export const quoteDeliveryInProgress = (quote) => pending.includes(quote.quoteDelivery?.status);
export const pendingQuoteDelivery = (attempt = 1) => ({ status: 'Pending', attempt, updatedAt: new Date() });

function deliveryJob({ template, idField }, id, attempt) {
  return { template, [idField]: String(id), attempt, idempotencyKey: `${template}-${id}-${attempt}` };
}

async function enqueuePending(delivery) {
  const { model, field } = delivery;
  await model.updateMany({
    [`${field}.status`]: 'Sending', [`${field}.updatedAt`]: { $lt: new Date(Date.now() - 300_000) },
  }, { $set: { [`${field}.status`]: 'Needs review', [`${field}.reason`]: 'Provider outcome is unknown.' } });
  const records = await model.find({ [`${field}.status`]: 'Pending' })
    .select(`_id ${field}.attempt`).sort({ [`${field}.updatedAt`]: 1 }).limit(100).lean();
  for (const record of records) {
    await enqueueEmail(deliveryJob(delivery, record._id, record[field].attempt));
  }
}

export async function enqueuePendingEmployeeInvitations() {
  await enqueuePending(employeeInviteDelivery);
}

export async function enqueuePendingClientEmails() {
  await Promise.all([enqueuePending(quoteDelivery), enqueuePending(inviteDelivery)]);
}

// A worker sweep can race this request. Both paths claim the same pending attempt.
async function dispatchPending(delivery, id, attempt) {
  const job = deliveryJob(delivery, id, attempt);
  if (!mailer || await emailWorkerOnline()) {
    try {
      await enqueueEmail(job);
      return;
    } catch (error) {
      logger.warn('Email could not be queued', { template: job.template, code: error.code || 'UNKNOWN' });
      if (!mailer) return;
    }
  }
  try {
    await deliverClientEmail(job, (message) => mailer.sendMail(message));
    return await delivery.model.findById(id).select(`+${delivery.field}`);
  } catch (error) {
    // The account or quote is already saved. A pending job can still be picked up by the worker.
    logger.warn('Email delivery status unavailable', { template: job.template, code: error.code || 'UNKNOWN' });
  }
}

export async function dispatchClientInvitation(userId, attempt) {
  const user = await dispatchPending(inviteDelivery, userId, attempt);
  return user?.clientInvite?.status || 'Pending';
}

export async function dispatchEmployeeInvitation(userId, attempt) {
  const user = await dispatchPending(employeeInviteDelivery, userId, attempt);
  return user?.employeeInvite?.status || 'Pending';
}

export async function dispatchQuoteEmail(quote) {
  return await dispatchPending(quoteDelivery, quote._id, quote.quoteDelivery.attempt) || quote;
}

function brandedEmail(content) {
  return `<div style="font-family:Arial,sans-serif;color:#282522"><div style="border-bottom:3px solid #df7847;padding:0 0 12px"><img src="${emailLogoUrl}" alt="Beltus logo" width="38" height="38" style="vertical-align:middle"> <strong>Beltus Software</strong></div>${content}<p>Regards,<br>Beltus Software</p></div>`;
}

export async function findActiveAccount(id, roleName, session = null) {
  const role = await Role.findOne({ name: roleName }).select('_id').session(session).lean();
  if (!role) return null;
  return User.findOne({ _id: id, roles: role._id, isActive: true, deletedAt: null })
    .select('email employeeId clientId firstName employeeEmailTypoConfirmed').session(session).lean();
}

export async function generateClientPdf(record) {
  const saved = record.toObject ? record.toObject() : record;
  const contact = saved.clientPhone == null || saved.clientAddress == null
    ? await registeredBillingDetails(saved.clientId) : {};
  const items = await snapshotPackages(saved.items, [], { legacy: true });
  return generateQuotePdf({
    ...saved, items,
    clientPhone: saved.clientPhone ?? contact.clientPhone,
    clientAddress: saved.clientAddress ?? contact.clientAddress,
  });
}

async function quoteMessage(quote, client) {
  const pdf = await generateClientPdf(quote);
  const link = escape(clientLoginUrl);
  const packageRows = quote.items.flatMap((item) => [
    item.packageNote && ['Package note', item.packageNote],
    item.packageDelivery && ['Delivery time', item.packageDelivery],
    item.packageSupport && ['Include Support', item.packageSupport],
    item.packageMinimumDuration && ['Minimum Duration', item.packageMinimumDuration],
  ].filter(Boolean).map(([label, value]) => `<br><strong>${label}:</strong> ${escape(value)}`)).join('');
  return {
    to: client.email, subject: `Quote ${quote.quoteNumber}: ${quote.title}`,
    html: brandedEmail(`<p>Dear ${escape(quote.clientName)},</p><p>Your Beltus quote is attached as a PDF. You can also view it in the <a href="${link}">Client Portal</a>.</p>
      <p><strong>Client ID</strong> ${escape(client.clientId || client.employeeId)}<br><strong>Quote</strong> ${escape(quote.title)}<br><strong>Reference</strong> ${escape(quote.quoteNumber)}<br><strong>Quote date</strong> ${dateLabel.format(quote.createdDate)}<br><strong>Valid until</strong> ${dateLabel.format(quote.validUntil)}${packageRows}</p>`),
    attachments: [{ filename: `Beltus-${quote.quoteNumber}.pdf`, content: pdf, contentType: 'application/pdf' }],
  };
}

function directInvitationMessage(account, role, password) {
  const login = role === 'Client' ? clientLoginUrl : 'https://beltus.in/login?type=employee';
  return {
    to: account.email,
    subject: `Your Beltus ${role} Portal sign-in details`,
    html: brandedEmail(`<p>Dear ${escape(account.firstName)},</p><p>Your ${role} Portal account is ready.</p>
      <p><strong>${role} ID</strong> ${escape(account.clientId || account.employeeId)}<br><strong>Registered email</strong> ${escape(account.email)}<br><strong>Password</strong> <code>${escape(password)}</code></p>
      <p>Sign in to the ${role} Portal at <a href="${escape(login)}">${escape(login)}</a> with your ${role} ID or registered email and the password above. Keep these details private.</p>`),
  };
}

export async function deliverClientEmail(job, sendEmail) {
  const isQuote = job.template === 'client-quote';
  const delivery = isQuote ? quoteDelivery : job.template === 'employee-invitation' ? employeeInviteDelivery : inviteDelivery;
  const { model, field, idField } = delivery;
  const id = job[idField];
  const attempt = job.attempt;
  const filter = { _id: id, [`${field}.attempt`]: attempt };
  if (delivery === inviteDelivery && !(await delivery.details.exists({ userId: id }))) {
    if (!(await User.exists({ _id: id, deletedAt: null }))) return { delivered: false };
    throw new Error('Account registration details are not available.');
  }
  const record = await model.findOneAndUpdate({ ...filter, [`${field}.status`]: 'Pending' }, {
    $set: { [`${field}.status`]: 'Sending', [`${field}.updatedAt`]: new Date() },
  }, { returnDocument: 'after' }).select(isQuote ? '' : `+${field}`).lean();
  if (!record) return { delivered: false };

  const finish = async (status, reason, credential) => {
    const now = new Date();
    const updated = await model.updateOne({
      ...filter, [`${field}.status`]: 'Sending',
      ...(credential && { email: credential.email, isActive: true, deletedAt: null, [passwordPendingField(field)]: true }),
    }, {
      $set: {
        [`${field}.status`]: status, [`${field}.updatedAt`]: now,
        ...(reason && { [`${field}.reason`]: reason }),
        ...(isQuote && status === 'Sent' && { emailSentAt: now }),
        ...(credential && { passwordHash: credential.passwordHash }),
      },
      ...(!isQuote && { $unset: {
        ...(status === 'Sent' && { [passwordPendingField(field)]: '' }),
        ...(delivery === inviteDelivery && { 'clientInvite.recipient': '' }),
      } }),
    });
    return { delivered: status === 'Sent' && Boolean(updated.matchedCount) };
  };
  let message;
  let credential;
  try {
    if (isQuote && record.status !== 'Sent') {
      return finish('Cancelled', 'The quote is no longer awaiting a decision.');
    }
    const client = await findActiveAccount(isQuote ? record.clientId : id, delivery.role || 'Client');
    if (!client || (isQuote && record.clientEmail !== client.email)) {
      return finish('Failed', 'The active client or registered email does not match this delivery.');
    }
    if (delivery === inviteDelivery && record.clientInvite.recipient && record.clientInvite.recipient !== client.email) {
      return finish('Cancelled', 'The registered email changed after the sign-in request.');
    }
    if (delivery === employeeInviteDelivery && unconfirmedEmployeeEmail(client)) {
      return finish('Failed', 'Check the work email in Edit employee before resending.');
    }
    if (isQuote) message = await quoteMessage(record, client);
    else {
      if (record[field]?.passwordMode !== 'direct') return finish('Failed', 'This invitation uses the retired setup flow. Send new sign-in details from the account list.');
      const password = generateClientPassword(delivery.passwordLength);
      const passwordHash = await bcrypt.hash(password, 12);
      const passwordFilter = {
        ...filter, email: client.email, isActive: true, deletedAt: null,
        [`${field}.status`]: 'Sending', [passwordPendingField(field)]: true,
      };
      if (!(await User.exists(passwordFilter))) return finish('Failed', 'The account changed before the email could be sent.');
      // Keep the current sign-in working until the provider accepts the replacement.
      credential = { email: client.email, passwordHash };
      message = directInvitationMessage(client, delivery.role, password);
    }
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
  const result = await finish('Sent', undefined, credential);
  if (credential && !result.delivered) return finish('Cancelled', 'The account changed during email delivery.');
  if (credential) await revokePreviousAccess(id);
  return result;
}
