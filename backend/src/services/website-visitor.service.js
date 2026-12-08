import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AnalyticsReceipt } from '../models/website-analytics.model.js';
import { VisitorDecision, VisitorGrant, VisitorSession } from '../models/website-visitor.model.js';
import { HttpError } from '../utils/http-error.js';
import { bucketExpiration, reportDates, safeEqual, startOfDay } from './website-privacy.service.js';

const idleMs = 30 * 60 * 1000;
const dayMs = 24 * 60 * 60 * 1000;
const pageSize = 25;
const majorityWrite = { writeConcern: { w: 'majority' } };
const countryNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const nonCountryCodes = new Set(['EU', 'EZ', 'UN', 'ZZ', 'XX', 'QO', 'XA', 'XB']);

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function tokenHash(token) {
  return typeof token === 'string' && /^[\w-]{43}$/.test(token) ? digest(`visitor\0${token}`) : null;
}

function activeGrant(token, date) {
  return { _id: tokenHash(token), visitorPolicyVersion: env.WEBSITE_VISITOR_POLICY_VERSION, expiresAt: { $gt: date } };
}

let indexes;
function ensureIndexes() {
  indexes ??= Promise.all([VisitorGrant, VisitorSession, VisitorDecision, AnalyticsReceipt].map((model) => model.createIndexes()))
    .catch((error) => { indexes = undefined; throw error; });
  return indexes;
}

export async function visitorGrantActive(token, date = new Date()) {
  return Boolean(tokenHash(token) && await VisitorGrant.exists(activeGrant(token, date)));
}

async function recordDecision(action, date, session) {
  const day = startOfDay(date);
  const visitorPolicyVersion = env.WEBSITE_VISITOR_POLICY_VERSION;
  const cookiePolicyVersion = env.WEBSITE_CONSENT_POLICY_VERSION;
  await VisitorDecision.updateOne({ _id: [day.toISOString(), visitorPolicyVersion, cookiePolicyVersion, action].join('|') }, {
    $setOnInsert: { day, action, visitorPolicyVersion, cookiePolicyVersion, expiresAt: bucketExpiration(day, env.WEBSITE_CONSENT_RETENTION_DAYS) },
    $inc: { count: 1 },
  }, { upsert: true, session });
}

export async function recordVisitorDecline(date = new Date()) {
  await ensureIndexes();
  await recordDecision('declined', date);
}

export async function revokeVisitorGrant(token, date = new Date()) {
  const hash = tokenHash(token);
  if (!hash) return false;
  const revoked = await mongoose.connection.transaction(async (session) => {
    // Deleting the grant conflicts with concurrent writes to the same visitor.
    const grant = await VisitorGrant.findOneAndDelete({ _id: hash }, { session });
    if (!grant) return false;
    await VisitorSession.deleteMany({ visitorId: grant.visitorId }, { session });
    return true;
  }, majorityWrite);
  if (revoked) {
    // Reporting availability must never decide whether withdrawal succeeds.
    await ensureIndexes().then(() => recordDecision('withdrawn', date))
      .catch(() => logger.warn('Visitor Analytics withdrawal counter write failed'));
  }
  return revoked;
}

export async function grantVisitorConsent(token, date = new Date()) {
  await ensureIndexes();
  const existing = tokenHash(token) && await VisitorGrant.findOne(activeGrant(token, date)).select('expiresAt').lean();
  if (existing) return { token, expiresAt: existing.expiresAt };
  if (tokenHash(token)) await revokeVisitorGrant(token, date);
  const secret = randomBytes(32).toString('base64url');
  const expiresAt = new Date(date.getTime() + env.WEBSITE_VISITOR_RETENTION_DAYS * dayMs);
  await mongoose.connection.transaction(async (session) => {
    await VisitorGrant.create([{
      _id: tokenHash(secret), visitorId: `VIS-${randomUUID()}`, grantedAt: date,
      visitorPolicyVersion: env.WEBSITE_VISITOR_POLICY_VERSION, expiresAt,
    }], { session });
    await recordDecision('granted', date, session);
  }, majorityWrite);
  return { token: secret, expiresAt };
}

export function coarseDevice(value = '') {
  const agent = value.slice(0, 1024);
  const os = /Android/i.test(agent) ? 'Android' : /iPhone|iPad|iPod/i.test(agent) ? 'iOS'
    : /Windows NT/i.test(agent) ? 'Windows' : /CrOS/i.test(agent) ? 'ChromeOS'
    : /Macintosh|Mac OS X/i.test(agent) ? 'macOS' : /Linux/i.test(agent) ? 'Linux' : 'Unknown';
  const browser = /Edg(?:e|A|iOS)?\//i.test(agent) ? 'Edge' : /OPR\/|Opera/i.test(agent) ? 'Opera'
    : /SamsungBrowser\//i.test(agent) ? 'Samsung Internet' : /Firefox\/|FxiOS\//i.test(agent) ? 'Firefox'
    : /Chrome\/|CriOS\//i.test(agent) ? 'Chrome' : /Safari\//i.test(agent) ? 'Safari' : 'Unknown';
  const device = /iPad|Tablet/i.test(agent) || (os === 'Android' && !/Mobile/i.test(agent)) ? 'Tablet'
    : /Mobile|iPhone|iPod/i.test(agent) ? 'Mobile' : os === 'Unknown' ? 'Unknown' : 'Desktop';
  return { device, os, browser };
}

export function trustedCountry(code, proof, date = new Date()) {
  if (!env.WEBSITE_VISITOR_GEO_KEY || typeof proof !== 'string' || typeof code !== 'string' ||
    !/^[A-Z]{2}$/.test(code) || nonCountryCodes.has(code) || !countryNames.of(code)) return undefined;
  const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(proof);
  if (!match || Math.abs(date.getTime() - Number(match[1]) * 1000) > 60_000) return undefined;
  const expected = createHmac('sha256', env.WEBSITE_VISITOR_GEO_KEY).update(`beltus-visitor-country/v1:${match[1]}:${code}`).digest('hex');
  return safeEqual(match[2], expected) ? code : undefined;
}

export async function recordVisitorEvent(token, consent, event, metadata, date = new Date()) {
  if (!tokenHash(token) || !consent || consent.visitorAnalytics === false ||
    (consent.visitorPolicyVersion && consent.visitorPolicyVersion !== env.WEBSITE_VISITOR_POLICY_VERSION)) {
    throw new HttpError(403, 'VISITOR_CONSENT_REQUIRED', 'Visitor Analytics consent is required.');
  }
  await ensureIndexes();
  const receipt = event.kind === 'view' ? digest(`visitor-event\0${tokenHash(token)}\0${event.eventId}`) : null;
  try {
    await mongoose.connection.transaction(async (session) => {
      const grant = await VisitorGrant.findOne(activeGrant(token, date)).session(session);
      if (!grant) throw new HttpError(403, 'VISITOR_CONSENT_REQUIRED', 'Visitor Analytics consent is required.');
      const continuing = grant.latestSession && date.getTime() - grant.lastActivityAt.getTime() < idleMs;
      const latest = grant.latestSession && (continuing || event.kind === 'activity')
        ? await VisitorSession.findById(grant.latestSession).session(session) : null;
      const visit = continuing ? latest : null;
      if (event.kind === 'activity' && (!latest || (latest.entryPage !== event.page && !latest.pages.some(({ page }) => page === event.page)))) return;

      if (receipt) await AnalyticsReceipt.create([{ _id: receipt, expiresAt: new Date(date.getTime() + 10 * 60 * 1000) }], { session });
      if (visit) {
        if (event.kind === 'view') {
          const entry = visit.pages.find(({ page }) => page === event.page);
          if (entry) entry.count++;
          else visit.pages.push({ page: event.page, count: 1 });
          visit.pageViews++;
        }
        // Force a write to the grant even for events sharing the same millisecond.
        await VisitorGrant.updateOne({ _id: grant.id }, { $inc: { eventVersion: 1 }, $max: { lastActivityAt: date } }, { session });
        if (date > visit.lastActivityAt) visit.lastActivityAt = date;
        await visit.save({ session });
        return;
      }

      const firstVisitAt = grant.firstVisitAt ?? (!grant.latestSession ? date : undefined);
      const [created] = await VisitorSession.create([{
        visitorId: grant.visitorId, firstVisitAt, startedAt: date, lastActivityAt: date, expiresAt: grant.expiresAt,
        returning: Boolean(grant.latestSession), ...coarseDevice(metadata.userAgent), country: trustedCountry(metadata.country, metadata.geoProof, date),
        entryPage: event.page, source: event.kind === 'view' ? event.source : 'internal',
        pages: event.kind === 'view' ? [{ page: event.page, count: 1 }] : [], pageViews: event.kind === 'view' ? 1 : 0,
        cookieDecision: consent.action || 'customized', aggregateAnalytics: consent.analytics, cookiePolicyVersion: consent.policyVersion,
        visitorPolicyVersion: grant.visitorPolicyVersion,
      }], { session });
      await VisitorGrant.updateOne({ _id: grant.id }, { $set: {
        latestSession: created._id, lastActivityAt: date, ...(firstVisitAt && { firstVisitAt }),
      } }, { session });
    }, majorityWrite);
  } catch (error) {
    if (receipt && error.code === 11000 && await AnalyticsReceipt.exists({ _id: receipt })) return;
    throw error;
  }
}

function breakdown(field) {
  return [
    { $group: { _id: { $ifNull: [`$${field}`, 'Unknown'] }, count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
  ];
}

export async function readVisitorReport(range, pageNumber, date = new Date()) {
  const { from, to, end } = reportDates(range, date);
  const match = { startedAt: { $gte: from, $lt: end }, expiresAt: { $gt: date } };
  const [result, choices, visitorTotals] = await Promise.all([
    VisitorSession.aggregate([
      { $match: match },
      { $sort: { startedAt: -1, _id: -1 } },
      { $set: { durationMs: { $subtract: ['$lastActivityAt', '$startedAt'] } } },
      { $facet: {
        summary: [{ $group: { _id: null, sessions: { $sum: 1 }, pageViews: { $sum: '$pageViews' }, averageDurationMs: { $avg: '$durationMs' } } }],
        device: breakdown('device'), browser: breakdown('browser'), os: breakdown('os'), country: breakdown('country'), source: breakdown('source'),
        pages: [
          { $unwind: '$pages' },
          { $group: { _id: '$pages.page', count: { $sum: '$pages.count' } } },
          { $sort: { count: -1, _id: 1 } },
        ],
        rows: [
          { $skip: (pageNumber - 1) * pageSize }, { $limit: pageSize },
          { $project: { visitorId: 1, firstVisitAt: 1, startedAt: 1, lastActivityAt: 1, returning: 1, country: 1, device: 1, browser: 1, os: 1, source: 1,
            entryPage: 1, pages: 1, durationMs: 1, cookieDecision: 1, aggregateAnalytics: 1, cookiePolicyVersion: 1, visitorPolicyVersion: 1 } },
        ],
      } },
    ]).option({ maxTimeMS: 10_000 }),
    readVisitorChoices(range, date),
    VisitorSession.aggregate([
      { $match: match },
      { $group: { _id: '$visitorId', returning: { $max: { $cond: ['$returning', 1, 0] } }, newVisitor: { $max: { $cond: ['$returning', 0, 1] } } } },
      { $group: { _id: null, uniqueVisitors: { $sum: 1 }, returningVisitors: { $sum: '$returning' }, newVisitors: { $sum: '$newVisitor' } } },
    ]).allowDiskUse(true).option({ maxTimeMS: 10_000 }),
  ]);
  const { summary = [], rows = [], ...breakdowns } = result[0] || {};
  const { sessions = 0, pageViews = 0, averageDurationMs = 0 } = summary[0] || {};
  const { uniqueVisitors = 0, returningVisitors = 0, newVisitors = 0 } = visitorTotals[0] || {};
  return { summary: { sessions, pageViews, averageDurationMs, uniqueVisitors, newVisitors, returningVisitors },
    breakdowns, rows, choices, page: pageNumber, pageSize };
}

export async function readVisitorChoices(range, date = new Date()) {
  const { from, end } = reportDates(range, date);
  return VisitorDecision.aggregate([
    { $match: { day: { $gte: from, $lt: end }, expiresAt: { $gt: date }, visitorPolicyVersion: env.WEBSITE_VISITOR_POLICY_VERSION } },
    { $group: { _id: '$action', count: { $sum: '$count' } } },
  ]).option({ maxTimeMS: 10_000 });
}
