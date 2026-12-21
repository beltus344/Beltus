import mongoose from 'mongoose';
import { MAX_PACKAGE_FEATURES } from '../config/quote-limits.mjs';

const packageSchema = new mongoose.Schema({
  category: { type: String, required: true, trim: true, maxlength: 80, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  price: { type: String, required: true, trim: true, maxlength: 100 },
  priceType: { type: String, required: true, trim: true, maxlength: 50 },
  termsAndConditions: { type: String, trim: true, maxlength: 5000, default: '' },
  taxRate: { type: Number, min: 0, max: 100, default: 18 },
  delivery: { type: String, trim: true, maxlength: 80, default: '' },
  minimumDuration: { type: String, trim: true, maxlength: 80, default: '' },
  completionTime: { type: String, trim: true, maxlength: 80, default: '' },
  support: { type: String, trim: true, maxlength: 100, default: '' },
  suitableFor: { type: String, trim: true, maxlength: 300, default: '' },
  note: { type: String, trim: true, maxlength: 500, default: '' },
  reporting: { type: String, trim: true, maxlength: 200, default: '' },
  badge: { type: String, trim: true, maxlength: 60, default: '' },
  features: { type: [String], default: [], validate: [(items) => items.length <= MAX_PACKAGE_FEATURES, `A package can have up to ${MAX_PACKAGE_FEATURES} features.`] },
  benefits: { type: [String], default: [], validate: [(items) => items.length <= 20, 'A package can have up to 20 benefits.'] },
  isCustom: { type: Boolean, default: false },
}, { timestamps: true, collection: 'packages' });

packageSchema.index({ category: 1, name: 1 }, { unique: true });

export const Package = mongoose.models.Package || mongoose.model('Package', packageSchema);
