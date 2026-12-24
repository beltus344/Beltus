import mongoose from 'mongoose';
import { billingPackageSchema } from './billing-package.schema.js';
import { MAX_ITEM_DESCRIPTION } from '../config/quote-limits.mjs';

const invoiceItemSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: MAX_ITEM_DESCRIPTION, default: '' },
  packageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Package', default: null },
  packageName: { type: String, trim: true, maxlength: 120, default: '' },
  packageDetails: billingPackageSchema,
  packageNote: { type: String, trim: true, maxlength: 500, default: '' },
  packageDelivery: { type: String, trim: true, maxlength: 80, default: '' },
  packageSupport: { type: String, trim: true, maxlength: 100, default: '' },
  packageMinimumDuration: { type: String, trim: true, maxlength: 80, default: '' },
  quantity: { type: Number, required: true, min: 0.01 },
  adjustmentPercent: { type: Number, default: 0 },
  rate: { type: Number, required: true, min: 0 },
  taxable: { type: Boolean, default: true },
  amount: { type: Number, required: true, min: 0 },
}, { _id: true });

const invoiceSchema = new mongoose.Schema({
  invoiceNumber: { type: String, required: true, unique: true, index: true },
  quoteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quote', required: true, unique: true, index: true },
  quoteNumber: { type: String, required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 10000, default: '' },
  clientRemoved: Boolean,
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required() { return !this.clientRemoved; }, index: true },
  clientName: { type: String, required: true, trim: true, maxlength: 160 },
  clientCompany: { type: String, trim: true, maxlength: 160, default: '' },
  clientEmail: { type: String, required() { return !this.clientRemoved; }, trim: true, lowercase: true, maxlength: 254 },
  clientPhone: { type: String, trim: true, maxlength: 40 },
  clientAddress: { type: String, trim: true, maxlength: 360 },
  quotationDate: Date,
  clientCode: String,
  items: { type: [invoiceItemSchema], required: true },
  currency: { type: String, enum: ['INR'], default: 'INR' },
  taxRate: { type: Number, min: 0, max: 100, default: 18 },
  pricesIncludeTax: { type: Boolean, default: false },
  discountType: { type: String, enum: ['none', 'percent', 'fixed'], default: 'none' },
  discountValue: { type: Number, min: 0, default: 0 },
  subtotal: { type: Number, required: true, min: 0 },
  taxTotal: { type: Number, required: true, min: 0 },
  discountTotal: { type: Number, required: true, min: 0 },
  total: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['Unpaid', 'Partially Paid', 'Paid'], default: 'Unpaid', index: true },
  issuedAt: { type: Date, required: true },
  acceptedAt: { type: Date, default: null },
  terms: { type: String, trim: true, maxlength: 5000, default: '' },
  sentById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  sentByName: { type: String, trim: true, maxlength: 160, default: '' },
  sentByEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  sentByRole: { type: String, enum: ['Admin', 'Employee', ''], default: '' },
}, { timestamps: true, collection: 'invoices' });

export const Invoice = mongoose.models.Invoice || mongoose.model('Invoice', invoiceSchema);
