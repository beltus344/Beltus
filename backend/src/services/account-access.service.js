import { PasswordResetToken } from '../models/password-reset-token.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';

export async function revokePreviousAccess(userId, session = null) {
  await PasswordResetToken.deleteMany({ userId }, { session });
  await RefreshSession.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
}

export async function saveAccountChanges(user, session = null) {
  const revoke = user.isModified('email') || user.isModified('passwordHash')
    || (user.isModified('isActive') && !user.isActive);
  await user.save({ session });
  if (revoke) await revokePreviousAccess(user._id, session);
}
