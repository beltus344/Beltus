import { queueFileCleanup } from './private-file.service.js';
import { ClientDetails } from '../models/client-details.model.js';
import { Counter } from '../models/counter.model.js';
import { Invoice } from '../models/invoice.model.js';
import { Project } from '../models/project.model.js';
import { Quote } from '../models/quote.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { removeAccountAccess } from './account-access.service.js';
import { clientIdCounter } from './client-id.service.js';

const formerClient = { clientId: null, clientName: 'Former client', clientCompany: '', clientEmail: '' };
const formerBillingContact = { ...formerClient, clientRemoved: true, clientPhone: '', clientAddress: '', clientCode: '' };

// Only immutable account links establish ownership. Emails and sign-in IDs can be reused.
export async function removeClientRecords({ id, roleId, deletedAt = null, email }, session) {
  const filter = { _id: id, deletedAt, ...(deletedAt ? { roles: [roleId], isActive: false, ...(email && { email }) } : { roles: roleId }) };
  const user = await User.findOne(filter).select('profileImage employeeId clientId +clientInvite').session(session).lean();
  // A concurrent registration may already have reclaimed this legacy address.
  if (!user && deletedAt && email) return [];
  if (!user) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
  const clientId = user._id;
  const sending = user.clientInvite?.status === 'Sending' || await Quote.exists({
    clientId, $or: [
      { 'quoteDelivery.status': 'Sending' },
      { invoiceEmailSendingAt: { $gte: new Date(Date.now() - 120_000) } },
    ],
  }).session(session);
  if (sending) throw new HttpError(409, 'CLIENT_EMAIL_IN_PROGRESS', 'Wait for email delivery to finish before deleting this client.');

  // Reserve historical numbers even when an old installation no longer has the date counter.
  const match = /^(CLI\d{2}[A-Z]{3}\d{2})(?:-(\d+))?$/.exec(user.clientId || user.employeeId);
  if (match) {
    await Counter.updateOne({ _id: clientIdCounter(match[1]) }, { $max: { value: Number(match[2] || 1) } }, { session, upsert: true });
  }
  await User.deleteOne(filter, { session });
  const profiles = await ClientDetails.find({ userId: clientId }).select('directoryPhoto').session(session).lean();
  await ClientDetails.deleteMany({ userId: clientId }, { session });
  await removeAccountAccess(clientId, 'client', session);
  await Project.updateMany({ clientId }, { $set: formerClient }, { session });
  await Quote.updateMany({ clientId }, {
    $set: formerBillingContact,
    $unset: { creationHash: '', quoteDelivery: '', invoiceEmailSendingAt: '' },
  }, { session });
  await Invoice.updateMany({ clientId }, { $set: formerBillingContact }, { session });
  const ids = [user.profileImage?.publicId, ...profiles.map((profile) => profile.directoryPhoto?.publicId)].filter(Boolean);
  await queueFileCleanup(ids, session);
  return ids;
}
