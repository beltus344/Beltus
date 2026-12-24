import mongoose from 'mongoose';
import { billingPackageSchema } from './billing-package.schema.js';
import { MAX_ITEM_DESCRIPTION } from '../config/quote-limits.mjs';

const lineItemSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: MAX_ITEM_DESCRIPTION, default: '' },
  packageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Package', default: null },
  packageName: { type: String, trim: true, maxlength: 120, default: '' },
  packageDetails: billingPackageSchema,
  packageNote: { type: String, trim: true, maxlength: 500, default: '' },
  packageDelivery: { type: String, trim: true, maxlength: 80, default: '' },
  packageSupport: { type: String, trim: true, maxlength: 100, default: '' },
  packageMinimumDuration: { type: String, trim: true, maxlength: 80, default: '' },
  quantity: { type: Number, required: true, min: 0.01, max: 1000000 },
  adjustmentPercent: { type: Number, min: -100, max: 1000, default: 0 },
  rate: { type: Number, required: true, min: 0, max: 1000000000 },
  taxable: { type: Boolean, default: true },
  amount: { type: Number, required: true, min: 0 },
}, { _id: true });

const quoteSchema = new mongoose.Schema({
  quoteNumber: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 10000, default: '' },
  clientRemoved: Boolean,
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required() { return !this.clientRemoved; }, index: true },
  clientName: { type: String, required: true, trim: true, maxlength: 160 },
  clientCompany: { type: String, trim: true, maxlength: 160, default: '' },
  clientEmail: { type: String, required() { return !this.clientRemoved; }, trim: true, lowercase: true, maxlength: 254 },
  clientPhone: { type: String, trim: true, maxlength: 40 },
  clientAddress: { type: String, trim: true, maxlength: 360 },
  status: { type: String, enum: ['Draft', 'Sent', 'Accepted', 'Invoiced', 'Cancelled', 'Declined', 'Expired'], default: 'Draft', index: true },
  items: { type: [lineItemSchema], validate: [(items) => items.length >= 1 && items.length <= 100, 'A quote must contain between 1 and 100 items.'] },
  currency: { type: String, enum: ['INR'], default: 'INR' },
  taxRate: { type: Number, min: 0, max: 100, default: 18 },
  pricesIncludeTax: { type: Boolean, default: false },
  discountType: { type: String, enum: ['none', 'percent', 'fixed'], default: 'none' },
  discountValue: { type: Number, min: 0, default: 0 },
  subtotal: { type: Number, required: true, min: 0 },
  taxTotal: { type: Number, required: true, min: 0 },
  discountTotal: { type: Number, required: true, min: 0 },
  total: { type: Number, required: true, min: 0 },
  createdDate: { type: Date, default: Date.now },
  validUntil: { type: Date, required: true },
  terms: { type: String, trim: true, maxlength: 5000, default: '' },
  clientCode: { type: String, maxlength: 32, default: '' },
  creationHash: { type: String, select: false },
  quoteDelivery: { type: mongoose.Schema.Types.Mixed },
  emailSentAt: { type: Date, default: null },
  acceptedAt: { type: Date, default: null },
  declinedAt: { type: Date, default: null },
  invoiceNumber: { type: String, trim: true, default: '' },
  invoiceIssuedAt: { type: Date, default: null },
  invoiceEmailSentAt: { type: Date, default: null },
  invoiceEmailSendingAt: { type: Date, default: null, select: false },
  createdById: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  createdByName: { type: String, trim: true, maxlength: 160, default: '' },
  createdByEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  createdByRole: { type: String, enum: ['Admin', 'Employee'], default: 'Admin' },
  sentById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  sentByName: { type: String, trim: true, maxlength: 160, default: '' },
  sentByEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  sentByRole: { type: String, enum: ['Admin', 'Employee', ''], default: '' },
}, { timestamps: true, collection: 'quotes' });

quoteSchema.index({ status: 1, createdDate: -1 });
quoteSchema.index({ clientId: 1, createdDate: -1 });

quoteSchema.index({ 'quoteDelivery.status': 1, 'quoteDelivery.updatedAt': 1 }, { sparse: true });

export const Quote = mongoose.models.Quote || mongoose.model('Quote', quoteSchema);
