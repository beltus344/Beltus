import { privateFile } from './private-file.schema.js';
import mongoose from 'mongoose';

const { ObjectId, Mixed } = mongoose.Schema.Types;
const employee = { type: ObjectId, required: true, ref: 'User' };
const model = (name, fields, indexes) => {
  const schema = new mongoose.Schema(fields, { timestamps: true });
  for (const [keys, options] of indexes) schema.index(keys, options);
  return mongoose.models[name] || mongoose.model(name, schema);
};

export const PayrollSalary = model('PayrollSalary', {
  employee, effective: String, revision: Number, structure: Mixed,
}, [[{ employee: 1, effective: -1, revision: -1 }, { unique: true }]]);

export const PayrollItem = model('PayrollItem', {
  _id: String, employee,
  period: { type: String, required: true },
  status: { type: String, required: true },
  snapshot: { type: Mixed, required: true },
  submittedBy: ObjectId,
  approvedBy: ObjectId,
  payment: Mixed,
  pdfFile: privateFile,
  pdf: { type: Buffer, select: false },
  delivery: Mixed,
}, [
  [{ employee: 1, period: -1 }, { unique: true }],
  [{ period: -1, status: 1, 'snapshot.department': 1 }, {}],
  [{ 'delivery.status': 1, 'delivery.updatedAt': 1 }, {}],
]);

export const PayrollEntry = model('PayrollEntry', {
  employee, period: String, kind: String, type: String, currency: String,
  amount: Number, description: String, category: String, expenseDate: String, method: String, status: String,
  createdBy: ObjectId, decidedBy: ObjectId, payrollId: String, advanceId: ObjectId,
  payment: Mixed, sourcePayrollId: String, receiptType: String,
  receiptFile: privateFile,
  receipt: { type: Buffer, select: false },
}, [[{ employee: 1, period: 1, status: 1 }, {}], [{ advanceId: 1, period: 1 }, {}]]);

export const PayrollAdvance = model('PayrollAdvance', {
  employee, kind: String, currency: String, amount: Number, description: String,
  schedule: [Mixed], status: String, createdBy: ObjectId, decidedBy: ObjectId,
}, [[{ employee: 1, createdAt: -1 }, {}]]);

export const PayrollAudit = model('PayrollAudit', {
  actor: Mixed, action: String, record: String, previous: Mixed, updated: Mixed,
}, [[{ createdAt: -1, _id: -1 }, {}]]);

export const PayrollSettings = model('PayrollSettings', {
  _id: String, separateApprover: Boolean, companyDetails: String,
}, []);

export const PayrollEmailVerification = model('PayrollEmailVerification', {
  _id: ObjectId, address: String, verifiedAt: Date,
  codeHash: { type: String, select: false }, expiresAt: Date, attempts: Number,
}, []);

export const PayrollPeriodLock = model('PayrollPeriodLock', {
  _id: String, sequence: Number,
}, []);
