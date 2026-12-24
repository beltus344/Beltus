import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.'],
  },
  employeeId: { type: String, required: true, unique: true, uppercase: true, trim: true, minlength: 3, maxlength: 32 },
  // Client accounts use a registration-date ID. Older sign-in IDs stay in employeeId.
  clientId: { type: String, unique: true, sparse: true, uppercase: true, trim: true, maxlength: 32 },
  passwordHash: { type: String, required: true, select: false },
  profileImage: { type: mongoose.Schema.Types.Mixed, default: null },
  firstName: { type: String, required: true, trim: true, maxlength: 80 },
  lastName: { type: String, required: true, trim: true, maxlength: 80 },
  employeeProfile: { type: mongoose.Schema.Types.Mixed, default: {} },
  clientInvite: { type: mongoose.Schema.Types.Mixed, select: false },
  clientInvitePasswordPending: { type: Boolean, select: false },
  employeeInvite: { type: mongoose.Schema.Types.Mixed, select: false },
  employeeInvitePasswordPending: { type: Boolean, select: false },
  employeeEmailTypoConfirmed: { type: Boolean, select: false },
  clientProfile: { type: mongoose.Schema.Types.Mixed, default: {} },
  roles: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Role' }],
  isActive: { type: Boolean, default: true },
  deletedAt: { type: Date, default: null },
}, { timestamps: true, collection: 'users' });

userSchema.index({ isActive: 1, deletedAt: 1 });

userSchema.index({ 'clientInvite.status': 1, 'clientInvite.updatedAt': 1 }, { sparse: true });

userSchema.index({ 'employeeInvite.status': 1, 'employeeInvite.updatedAt': 1 }, { sparse: true });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
