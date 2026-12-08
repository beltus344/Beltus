import mongoose from 'mongoose';

const cookieConsentSchema = new mongoose.Schema({
  _id: String,
  day: { type: Date, required: true },
  policyVersion: { type: String, required: true },
  necessary: { type: Boolean, required: true },
  analytics: { type: Boolean, required: true },
  performance: { type: Boolean, required: true },
  marketing: { type: Boolean, required: true },
  visitorAnalytics: Boolean,
  visitorPolicyVersion: String,
  action: { type: String, enum: ['accepted', 'rejected', 'customized', 'withdrawn'], required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
}, { collection: 'cookie_consent_daily', versionKey: false, strict: 'throw' });

cookieConsentSchema.index({ day: 1 });
cookieConsentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const CookieConsent = mongoose.models.CookieConsent || mongoose.model('CookieConsent', cookieConsentSchema);
