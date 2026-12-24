import { ClientDetails } from '../models/client-details.model.js';
import { User } from '../models/user.model.js';
import { lockAccountForWrite } from './account-access.service.js';

export function clientName(user) {
  return `${user.firstName} ${user.lastName}`.trim();
}

export async function registeredBillingDetails(userId, session = null) {
  const record = await ClientDetails.findOne({ userId })
    .select('details.phone details.billingAddress details.address').session(session).lean();
  const details = record?.details || {};
  const fallback = details.phone == null || (details.billingAddress ?? details.address) == null
    ? await User.findById(userId).select('clientProfile.phone clientProfile.billingAddress clientProfile.address').session(session).lean()
    : null;
  return {
    clientPhone: details.phone ?? fallback?.clientProfile?.phone ?? '',
    clientAddress: details.billingAddress ?? details.address ?? fallback?.clientProfile?.billingAddress ?? fallback?.clientProfile?.address ?? '',
  };
}

export async function getOrCreateClientDetails(user, name = clientName(user), session = null) {
  const existing = await ClientDetails.findOne({ userId: user._id }).session(session).lean();
  if (existing) return existing;
  if (!session) return User.db.transaction((tx) => getOrCreateClientDetails(user, name, tx));
  await lockAccountForWrite(user._id, session);
  return ClientDetails.findOneAndUpdate(
    { userId: user._id },
    { $setOnInsert: {
      clientId: user.clientId || user.employeeId,
      email: user.email,
      name,
      details: user.clientProfile || {},
    } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session },
  ).lean();
}
