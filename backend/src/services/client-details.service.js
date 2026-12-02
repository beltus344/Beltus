import { ClientDetails } from '../models/client-details.model.js';

export function clientName(user) {
  return `${user.firstName} ${user.lastName}`.trim();
}

export async function getOrCreateClientDetails(user) {
  return ClientDetails.findOneAndUpdate(
    { userId: user._id },
    { $setOnInsert: {
      clientId: user.employeeId,
      email: user.email,
      name: clientName(user),
      details: user.clientProfile || {},
    } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
}
