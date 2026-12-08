import mongoose from 'mongoose';
import { PAGE_BUCKETS, SOURCES } from '../config/website-privacy.mjs';

const analyticsSchema = new mongoose.Schema({
  _id: String,
  day: { type: Date, required: true },
  kind: { type: String, enum: ['server_request', 'consented_view'], required: true },
  page: { type: String, enum: PAGE_BUCKETS, required: true },
  source: { type: String, enum: SOURCES, required: true },
  policyVersion: String,
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
}, { collection: 'website_analytics_daily', versionKey: false, strict: 'throw' });

analyticsSchema.index({ day: 1, kind: 1 });
analyticsSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const receiptSchema = new mongoose.Schema({
  _id: String,
  expiresAt: { type: Date, required: true },
}, { collection: 'website_analytics_receipts', versionKey: false, strict: 'throw' });

receiptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const WebsiteAnalytics = mongoose.models.WebsiteAnalytics || mongoose.model('WebsiteAnalytics', analyticsSchema);
export const AnalyticsReceipt = mongoose.models.AnalyticsReceipt || mongoose.model('AnalyticsReceipt', receiptSchema);
