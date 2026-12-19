import { ClientDetails } from '../models/client-details.model.js';
import { User } from '../models/user.model.js';

export function clientName(user) {
  return `${user.firstName} ${user.lastName}`.trim();
}

export async function registeredClientPhone(userId, session = null) {
  const details = await ClientDetails.findOne({ userId }).select('details.phone').session(session).lean();
  if (details?.details?.phone != null) return details.details.phone;

  const user = await User.findById(userId).select('clientProfile.phone').session(session).lean();
  return user?.clientProfile?.phone ?? '';
}

export async function getOrCreateClientDetails(user, name = clientName(user)) {
  return ClientDetails.findOneAndUpdate(
    { userId: user._id },
    { $setOnInsert: {
      clientId: user.employeeId,
      email: user.email,
      name,
      details: user.clientProfile || {},
    } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
}
