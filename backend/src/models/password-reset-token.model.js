import mongoose from 'mongoose';

const passwordResetTokenSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  tokenHash: { type: String, required: true, unique: true, select: false },
  email: { type: String, lowercase: true, trim: true, maxlength: 254 },
  temporaryPasswordHash: { type: String, select: false },
  temporaryPasswordAttempts: Number,
  expiresAt: { type: Date, required: true },
}, { timestamps: true, collection: 'password_reset_tokens' });

passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
passwordResetTokenSchema.index({ userId: 1 });

export const PasswordResetToken = mongoose.models.PasswordResetToken || mongoose.model('PasswordResetToken', passwordResetTokenSchema);
