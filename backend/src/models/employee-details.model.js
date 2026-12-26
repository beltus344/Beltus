import { privateFile } from './private-file.schema.js';
import mongoose from 'mongoose';
import { directoryPhotoSchema } from './directory-photo.schema.js';

const employeeDetailsSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  employeeId: { type: String, required: true, uppercase: true, trim: true, index: true },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  // Managed by administrators. The personal portal avatar belongs to User.profileImage.
  directoryPhoto: { type: directoryPhotoSchema, default: null },
  // The general employee profile contains only the last four digits.
  aadhaarEncrypted: { type: String, select: false },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  previousSalarySlipFile: privateFile,
  previousSalarySlip: { type: Buffer, select: false },
  previousSalarySlipMime: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'] },
  previousSalarySlipIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'EmployeePreviousSalarySlip' }],
  offerLetter: mongoose.Schema.Types.Mixed,
  offerLetterProfile: mongoose.Schema.Types.Mixed,
  offerLetterLayoutVersion: Number,
  offerLetterPdfFile: privateFile,
  offerLetterPdf: { type: Buffer, select: false },
  offerLetterEmail: {
    status: { type: String, enum: ['pending', 'sending', 'sent', 'failed', 'not-sent'], default: 'not-sent' },
    attempt: { type: Number, min: 0, default: 0 },
    startedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    lastError: { type: String, maxlength: 300, default: '' },
  },
}, { timestamps: true, collection: 'employee_details' });

export const EmployeeDetails = mongoose.models.EmployeeDetails || mongoose.model('EmployeeDetails', employeeDetailsSchema);

// A title remains reusable even after its last employee changes roles.
const designationSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true, maxlength: 100 },
}, { collection: 'employee_designations', versionKey: false });

export const EmployeeDesignation = mongoose.models.EmployeeDesignation || mongoose.model('EmployeeDesignation', designationSchema);

export function rememberDesignation(name, session) {
  return EmployeeDesignation.updateOne(
    { _id: name.toLowerCase() }, { $setOnInsert: { name } }, { session, upsert: true },
  );
}

const previousSalarySlipSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  mime: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
  contentFile: privateFile,
  content: { type: Buffer, select: false, required() { return !this.contentFile; } },
}, { timestamps: true });

export const EmployeePreviousSalarySlip = mongoose.models.EmployeePreviousSalarySlip
  || mongoose.model('EmployeePreviousSalarySlip', previousSalarySlipSchema);

export function previousSalarySlipIds(profile) {
  return [
    ...(profile?.previousSalarySlipMime ? ['legacy'] : []),
    ...(profile?.previousSalarySlipIds || []).map(String),
  ];
}
