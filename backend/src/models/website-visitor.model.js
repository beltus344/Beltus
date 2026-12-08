import mongoose from 'mongoose';
import { PAGE_BUCKETS, SOURCES } from '../config/website-privacy.mjs';

const { Schema } = mongoose;
const options = { versionKey: false, strict: 'throw' };
const expiry = { type: Date, required: true };
const grant = new Schema({
  _id: String,
  visitorId: { type: String, required: true },
  grantedAt: { type: Date, required: true },
  visitorPolicyVersion: { type: String, required: true },
  expiresAt: expiry,
  latestSession: Schema.Types.ObjectId,
  firstVisitAt: Date,
  lastActivityAt: Date,
  eventVersion: Number,
}, { ...options, collection: 'website_visitor_grants' });

const page = new Schema({
  page: { type: String, enum: PAGE_BUCKETS, required: true },
  count: { type: Number, required: true },
}, { ...options, _id: false });

const visit = new Schema({
  visitorId: { type: String, required: true },
  firstVisitAt: Date,
  startedAt: { type: Date, required: true },
  lastActivityAt: { type: Date, required: true },
  expiresAt: expiry,
  returning: { type: Boolean, required: true },
  country: String,
  device: { type: String, required: true },
  os: { type: String, required: true },
  browser: { type: String, required: true },
  source: { type: String, enum: SOURCES, required: true },
  entryPage: { type: String, enum: PAGE_BUCKETS },
  pages: { type: [page], required: true },
  pageViews: { type: Number, required: true },
  cookieDecision: { type: String, enum: ['customized', 'accepted', 'rejected', 'withdrawn'], required: true },
  aggregateAnalytics: { type: Boolean, required: true },
  cookiePolicyVersion: { type: String, required: true },
  visitorPolicyVersion: { type: String, required: true },
}, { ...options, collection: 'website_visitor_sessions' });
visit.index({ startedAt: -1, _id: -1 });
visit.index({ visitorId: 1 });

const decision = new Schema({
  _id: String,
  day: { type: Date, required: true },
  action: { type: String, enum: ['granted', 'declined', 'withdrawn'], required: true },
  visitorPolicyVersion: { type: String, required: true },
  cookiePolicyVersion: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: expiry,
}, { ...options, collection: 'website_visitor_consent_daily' });
decision.index({ day: 1 });

for (const schema of [grant, visit, decision]) schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const VisitorGrant = mongoose.models.VisitorGrant || mongoose.model('VisitorGrant', grant);
export const VisitorSession = mongoose.models.VisitorSession || mongoose.model('VisitorSession', visit);
export const VisitorDecision = mongoose.models.VisitorDecision || mongoose.model('VisitorDecision', decision);
