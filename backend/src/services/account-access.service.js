import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { ActivityLog } from '../models/activity-log.model.js';
import { PasswordResetToken } from '../models/password-reset-token.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';

// A snapshot read alone cannot prevent a concurrent delete from leaving newly inserted child rows.
export async function lockAccountForWrite(userId, session) {
  const result = await User.updateOne({ _id: userId, deletedAt: null },
    { $inc: { __v: 1 } }, { session, timestamps: false });
  if (!result.matchedCount) throw new HttpError(409, 'ACCOUNT_REMOVED', 'This account was deleted. Refresh the page.');
}

export async function removeAccountAccess(userId, kind, session) {
  await PasswordResetToken.deleteMany({ userId }, { session });
  await RefreshSession.deleteMany({ userId }, { session });
  await ActivityLog.deleteMany({ $or: [
    { actorId: userId },
    { entityType: kind === 'employee' ? /^(user|employee)$/i : /^(user|client)$/i, entityId: String(userId) },
  ] }, { session });
}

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
