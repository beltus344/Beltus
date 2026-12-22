import mongoose from 'mongoose';

// Store the catalogue content in the issued document, including exact feature boundaries.
export const billingPackageSchema = new mongoose.Schema({
  category: String,
  priceType: String,
  price: String,
  taxRate: Number,
  completionTime: String,
  suitableFor: String,
  reporting: String,
  badge: String,
  features: [String],
  benefits: [String],
  termsAndConditions: String,
}, { _id: false });
