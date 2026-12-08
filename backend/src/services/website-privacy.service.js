import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import { CONSENT_MAX_AGE, OPTIONAL_CATEGORIES, PAGE_BUCKETS, SOURCES } from '../config/website-privacy.mjs';
import { CookieConsent } from '../models/cookie-consent.model.js';
import { AnalyticsReceipt, WebsiteAnalytics } from '../models/website-analytics.model.js';
import { HttpError } from '../utils/http-error.js';

const DAY = 24 * 60 * 60 * 1000;
export const preferencesSchema = z.strictObject({
  analytics: z.boolean(),
  performance: z.boolean(),
  marketing: z.boolean(),
});
const cookieSchema = preferencesSchema.extend({
  policyVersion: z.string(),
  recordedAt: z.number().int(),
  action: z.enum(['accepted', 'rejected', 'customized', 'withdrawn']).optional(),
  visitorAnalytics: z.boolean().optional(),
  visitorPolicyVersion: z.string().optional(),
});

export function safeEqual(first, second) {
  const a = Buffer.from(first);
  const b = Buffer.from(second);
  return a.length === b.length && timingSafeEqual(a, b);
}

function signature(value) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET).update('beltus/cookie-consent/v1\0').update(value).digest('base64url');
}

export function signConsent(state) {
  const value = Buffer.from(JSON.stringify(state)).toString('base64url');
  return `${value}.${signature(value)}`;
}

export function readConsent(cookie, now = Date.now()) {
  if (typeof cookie !== 'string' || !/^[\w-]{1,400}\.[\w-]{43}$/.test(cookie)) return null;
  const [value, proof] = cookie.split('.');
  if (!safeEqual(signature(value), proof)) return null;
  try {
    const state = cookieSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString()));
    if (state.policyVersion !== env.WEBSITE_CONSENT_POLICY_VERSION || state.recordedAt > now || now - state.recordedAt >= CONSENT_MAX_AGE) return null;
    return { ...state, necessary: true };
  } catch {
    return null;
  }
}

export function startOfDay(date = new Date()) {
  return new Date(Math.floor(date.getTime() / DAY) * DAY);
}

export function bucketExpiration(day, days) {
  return new Date(day.getTime() + days * DAY);
}

let indexInitialization;
function ensureIndexes() {
  indexInitialization ??= Promise.all([
    CookieConsent.createIndexes(),
    WebsiteAnalytics.createIndexes(),
    AnalyticsReceipt.createIndexes(),
  ]).catch((error) => {
    indexInitialization = undefined;
    throw error;
  });
  return indexInitialization;
}

export async function recordConsent(action, preferences, date = new Date(), visitorAnalytics = false) {
  await ensureIndexes();
  const day = startOfDay(date);
  const policyVersion = env.WEBSITE_CONSENT_POLICY_VERSION;
  const choiceMask = OPTIONAL_CATEGORIES.map((key) => Number(preferences[key])).join('');
  const key = [day.toISOString(), policyVersion, action, choiceMask, ...(visitorAnalytics ? [env.WEBSITE_VISITOR_POLICY_VERSION] : [])].join('|');
  await CookieConsent.updateOne({ _id: key }, {
    $setOnInsert: { day, policyVersion, action, necessary: true, ...preferences,
      ...(visitorAnalytics && { visitorAnalytics, visitorPolicyVersion: env.WEBSITE_VISITOR_POLICY_VERSION }),
    },
    $min: { expiresAt: bucketExpiration(day, env.WEBSITE_CONSENT_RETENTION_DAYS) },
    $inc: { count: 1 },
  }, { upsert: true });
}

async function incrementTraffic(kind, { page, source }, date, session) {
  const day = startOfDay(date);
  const policyVersion = kind === 'consented_view' ? env.WEBSITE_CONSENT_POLICY_VERSION : '';
  const key = [day.toISOString(), kind, page, source, policyVersion].join('|');
  return WebsiteAnalytics.updateOne({ _id: key }, {
    $setOnInsert: { day, kind, page, source, policyVersion },
    $min: { expiresAt: bucketExpiration(day, env.WEBSITE_ANALYTICS_RETENTION_DAYS) },
    $inc: { count: 1 },
  }, { upsert: true, session });
}

export async function recordRequest(event, date = new Date()) {
  await ensureIndexes();
  await incrementTraffic('server_request', event, date);
}

export async function recordConsentedView(event, date = new Date()) {
  await ensureIndexes();
  const hash = createHash('sha256').update(event.eventId).digest('hex');
  const receipt = { _id: hash, expiresAt: new Date(date.getTime() + 10 * 60 * 1000) };
  try {
    await mongoose.connection.transaction(async (session) => {
      await AnalyticsReceipt.create([receipt], { session });
      await incrementTraffic('consented_view', event, date, session);
    });
  } catch (error) {
    if (error.code === 11000 && await AnalyticsReceipt.exists({ _id: hash })) return;
    throw error;
  }
}

export function reportDates(range, date = new Date()) {
  const today = startOfDay(date);
  const from = range.from ? new Date(`${range.from}T00:00:00Z`) : new Date(today.getTime() - (range.days - 1) * DAY);
  const to = range.to ? new Date(`${range.to}T00:00:00Z`) : today;
  if (from > to || to > today || to - from >= 90 * DAY) {
    throw new HttpError(422, 'INVALID_REPORT_RANGE', 'Choose up to 90 calendar days ending on or before today (UTC).');
  }
  return { from, to, today, end: new Date(to.getTime() + DAY) };
}

export async function readPrivacyReport(range, date = new Date()) {
  const { from, to, today, end } = reportDates(range, date);
  const match = { day: { $gte: from, $lt: end }, expiresAt: { $gt: date } };
  const [traffic, consent] = await Promise.all([
    WebsiteAnalytics.aggregate([
      { $match: { ...match, kind: { $in: ['server_request', 'consented_view'] }, count: { $gt: 0 } } },
      { $facet: {
        timeseries: [
          { $group: { _id: { day: '$day', kind: '$kind' }, count: { $sum: '$count' } } },
          { $sort: { '_id.day': 1, '_id.kind': 1 } },
        ],
        pages: [
          { $match: { page: { $in: PAGE_BUCKETS } } },
          { $group: { _id: { page: '$page', kind: '$kind' }, count: { $sum: '$count' } } },
          { $sort: { count: -1, '_id.page': 1 } },
        ],
        sources: [
          { $match: { source: { $in: SOURCES } } },
          { $group: { _id: { source: '$source', kind: '$kind' }, count: { $sum: '$count' } } },
          { $sort: { count: -1, '_id.source': 1 } },
        ],
      } },
    ]),
    CookieConsent.aggregate([
      { $match: { ...match, policyVersion: env.WEBSITE_CONSENT_POLICY_VERSION } },
      { $group: {
        _id: '$action', count: { $sum: '$count' },
        analytics: { $sum: { $cond: ['$analytics', '$count', 0] } },
        performance: { $sum: { $cond: ['$performance', '$count', 0] } },
        marketing: { $sum: { $cond: ['$marketing', '$count', 0] } },
        visitorAnalytics: { $sum: { $cond: ['$visitorAnalytics', '$count', 0] } },
      } },
    ]),
  ]);
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    today: today.toISOString(),
    traffic: traffic[0] || { timeseries: [], pages: [], sources: [] },
    consent,
  };
}
