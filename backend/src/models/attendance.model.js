import { privateFile } from './private-file.schema.js';
import mongoose from 'mongoose';

const { Schema } = mongoose;
const userId = { type: Schema.Types.ObjectId, ref: 'User', required: true };

const recordSchema = new Schema({
  userId,
  employeeId: { type: String, required: true },
  department: { type: String, required: true },
  attendanceDate: { type: String, required: true },
  timezone: { type: String, required: true },
  checkInAt: { type: Date, required: true },
  checkInPhotoAt: Date,
  checkInPhotoFile: privateFile,
  checkInPhoto: { type: Buffer, select: false },
  checkInThumbnailFile: privateFile,
  checkInThumbnail: { type: Buffer, select: false },
  checkOutAt: Date,
  autoLogoutAt: Date,
  open: { type: Boolean, required: true },
  workingDurationMinutes: Number,
  schedule: {
    start: String,
    end: String,
    graceMinutes: Number,
    breakMinutes: Number,
    minimumMinutes: Number,
  },
  checkInMethod: { type: String, enum: ['browser-face-detection', 'approved-exception'], required: true },
  checkOutMethod: { type: String, enum: ['browser-face-detection', 'approved-exception', 'automatic-midnight'] },
  checkInRequest: { type: String, select: false },
  checkOutRequest: { type: String, select: false },
  noticeVersion: String,
}, { collection: 'attendance_records', timestamps: true });
recordSchema.index({ userId: 1, attendanceDate: 1 }, { unique: true });
recordSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { open: true } });
recordSchema.index({ autoLogoutAt: 1 }, { partialFilterExpression: { open: true } });
recordSchema.index({ attendanceDate: -1, userId: 1 });
recordSchema.index({ userId: 1, checkInAt: 1 });

const locationPoint = new Schema({
  latitude: Number,
  longitude: Number,
  accuracy: Number,
  capturedAt: Date,
  address: { type: String, maxlength: 320 },
  placeDistanceMetres: Number,
  fence: { type: Schema.Types.Mixed },
}, { _id: false });

const locationSchema = new Schema({
  recordId: { type: Schema.Types.ObjectId, required: true },
  userId,
  action: { type: String, enum: ['check-in', 'check-out'], required: true },
  point: { type: locationPoint, required: true },
  expiresAt: { type: Date, required: true },
}, { collection: 'attendance_locations' });
locationSchema.index({ recordId: 1, action: 1 }, { unique: true });
locationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const settingsSchema = new Schema({
  _id: String,
  policy: Schema.Types.Mixed,
  planning: Schema.Types.Mixed,
  revision: Number,
  resetVersion: Number,
}, { collection: 'attendance_settings', timestamps: true });

const auditSchema = new Schema({
  actorId: { ...userId, required() { return this.action !== 'automatic-logout'; } },
  actorName: String,
  actorRoles: [String],
  userId,
  recordId: Schema.Types.ObjectId,
  action: { type: String, required: true },
  before: Schema.Types.Mixed,
  after: Schema.Types.Mixed,
  reason: { type: String, required: true },
  occurredAt: { type: Date, required: true },
}, { collection: 'attendance_audit_logs' });
auditSchema.index({ userId: 1, occurredAt: -1 });

const exceptionSchema = new Schema({
  userId,
  attendanceDate: { type: String, required: true },
  kind: { type: String, enum: ['check-in', 'check-out', 'leave'], required: true },
  leaveType: String,
  creditDate: String,
  decision: String,
  reason: { type: String, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  reviewedAt: Date,
  reviewerId: Schema.Types.ObjectId,
}, { collection: 'attendance_exceptions', timestamps: true });
exceptionSchema.index({ userId: 1, attendanceDate: 1, kind: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });
exceptionSchema.index({ status: 1, attendanceDate: -1 });
exceptionSchema.index({ userId: 1, attendanceDate: 1, kind: 1, status: 1 });

export const AttendanceRecord = mongoose.model('AttendanceRecord', recordSchema);
export const AttendanceLocation = mongoose.model('AttendanceLocation', locationSchema);
export const AttendanceSettings = mongoose.model('AttendanceSettings', settingsSchema);
export const AttendanceAudit = mongoose.model('AttendanceAudit', auditSchema);
export const AttendanceException = mongoose.model('AttendanceException', exceptionSchema);
