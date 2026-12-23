import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { z } from 'zod';
import { env, frontendOrigins } from '../config/env.js';
import { redis } from '../config/redis.js';
import { logger } from '../config/logger.js';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { HttpError } from '../utils/http-error.js';
import {
  ALL_OPTIONAL, NO_OPTIONAL, CONSENT_COOKIE, CONSENT_MAX_AGE, OPTIONAL_CATEGORIES,
  PAGE_BUCKETS, SOURCES, VISITOR_COOKIE, VISITOR_GEO_HEADERS, aggregateStatsEnabled,
} from '../config/website-privacy.mjs';
import {
  preferencesSchema, readConsent, signConsent, recordConsent, recordRequest,
  recordConsentedView, readPrivacyReport, safeEqual,
} from '../services/website-privacy.service.js';
import { grantVisitorConsent, readVisitorChoices, readVisitorReport, recordVisitorDecline, recordVisitorEvent, revokeVisitorGrant, visitorGrantActive } from '../services/website-visitor.service.js';

const router = Router();
const intentSchema = z.discriminatedUnion('intent', [
  z.strictObject({ intent: z.literal('accepted'), visitorChoice: z.literal('enable').optional(), visitorPolicyVersion: z.string().max(32).optional() }),
  z.strictObject({ intent: z.literal('rejected') }),
  z.strictObject({ intent: z.literal('customized'), preferences: preferencesSchema,
    visitorAnalytics: z.boolean().optional(), visitorChoice: z.enum(['enable', 'disable']).optional(), visitorPolicyVersion: z.string().max(32).optional(),
  }),
]);
const trafficSchema = z.strictObject({ page: z.enum(PAGE_BUCKETS), source: z.enum(SOURCES) });
const optionalViewSchema = trafficSchema.extend({ eventId: z.uuidv4() });
const visitorEventSchema = z.discriminatedUnion('kind', [
  optionalViewSchema.extend({ kind: z.literal('view') }),
  z.strictObject({ kind: z.literal('activity'), page: z.enum(PAGE_BUCKETS) }),
]);
const relativeRange = z.strictObject({ days: z.enum(['1', '7', '30', '90']).default('30').transform(Number) });
const customRange = z.strictObject({ from: z.iso.date(), to: z.iso.date() });
const reportRangeSchema = z.union([relativeRange, customRange]);
const pagination = { page: z.string().regex(/^[1-9]\d{0,5}$/).default('1').transform(Number) };
const visitorReportSchema = z.union([relativeRange.extend(pagination), customRange.extend(pagination)]);
const reportAccess = [authenticate, requirePermission('system.manage', { roleName: 'Super Admin', page: 'analytics' })];
const cookieOptions = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: '/' };
const visitorCookieOptions = { ...cookieOptions, path: '/api/v1/website' };

function limiter(name, limit, handler) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    keyGenerator: () => 'global',
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(handler && { handler }),
    ...(!handler && redis && env.NODE_ENV === 'production' && { store: new RedisStore({
      sendCommand: (...args) => redis.call(...args),
      prefix: `beltuz:ratelimit:website:${name}:`,
    }) }),
  });
}

// Under load, standard choices and withdrawal stay available. New visitor grants are rate-limited.
const consentLimiter = limiter('consent', 300, (request, _response, next) => {
  request.skipConsentCounter = true;
  next();
});

function browserWrite(request, _response, next) {
  if (!request.is('application/json') || !frontendOrigins.includes(request.get('origin'))) {
    return next(new HttpError(403, 'WEBSITE_ORIGIN_REQUIRED', 'Use this website to manage cookie preferences.'));
  }
  next();
}

function currentConsent(request) {
  return readConsent(request.cookies?.[CONSENT_COOKIE]);
}

async function saveConsent(request, response, action, preferences, visitorAnalytics, visitorPolicyVersion) {
  const previous = currentConsent(request);
  const token = request.cookies?.[VISITOR_COOKIE];
  const date = new Date();
  let detailedConsent = false;
  let revoked = false;
  if (visitorAnalytics === true) {
    if (request.skipConsentCounter) {
      throw new HttpError(429, 'VISITOR_OPT_IN_RATE_LIMITED', 'Visitor Analytics is busy. Try again shortly.');
    }
    if (visitorPolicyVersion !== env.WEBSITE_VISITOR_POLICY_VERSION) {
      throw new HttpError(422, 'VISITOR_POLICY_CHANGED', 'Reload the website to review the current Visitor Analytics choice.');
    }
    const grant = await grantVisitorConsent(token, date);
    response.cookie(VISITOR_COOKIE, grant.token, { ...visitorCookieOptions, expires: grant.expiresAt });
    detailedConsent = true;
  } else if (token) {
    if (visitorAnalytics === undefined && ['accepted', 'customized'].includes(action)) detailedConsent = await visitorGrantActive(token, date);
    else {
      revoked = await revokeVisitorGrant(token, date);
      response.clearCookie(VISITOR_COOKIE, visitorCookieOptions);
    }
  }
  const state = { ...preferences, action, policyVersion: env.WEBSITE_CONSENT_POLICY_VERSION, recordedAt: date.getTime(),
    visitorAnalytics: detailedConsent, ...(detailedConsent && { visitorPolicyVersion: env.WEBSITE_VISITOR_POLICY_VERSION }),
  };
  const changed = !previous || OPTIONAL_CATEGORIES.some((category) => previous[category] !== preferences[category]) ||
    (previous.visitorAnalytics === true) !== detailedConsent || revoked || (previous.action && previous.action !== action);
  if (!request.skipConsentCounter && !revoked && (visitorAnalytics === false || action === 'rejected') &&
    (changed || action === 'rejected' && previous?.action !== 'rejected')) {
    void recordVisitorDecline(date).catch(() => logger.warn('Visitor Analytics choice counter write failed'));
  }
  response.cookie(CONSENT_COOKIE, signConsent(state), { ...cookieOptions, maxAge: CONSENT_MAX_AGE });
  response.json({ ok: true, data: { consent: { ...state, necessary: true } } });
  if (changed && (action !== 'withdrawn' || previous) && !request.skipConsentCounter) {
    const includesVisitorAnalytics = action === 'accepted' ? visitorAnalytics === true : detailedConsent;
    void recordConsent(action, preferences, date, includesVisitorAnalytics).catch(() => logger.warn('Website consent counter write failed'));
  }
}

router.use((_request, response, next) => {
  response.setHeader('Cache-Control', 'private, no-store');
  next();
});

router.get('/consent', async (request, response) => {
  const consent = currentConsent(request);
  const visitorAnalytics = consent && consent.visitorAnalytics !== false ? await visitorGrantActive(request.cookies?.[VISITOR_COOKIE]).catch(() => {
    logger.warn('Visitor Analytics consent status unavailable');
    return false;
  }) : false;
  response.json({ ok: true, data: {
    consent: consent && { ...consent, visitorAnalytics }, policyVersion: env.WEBSITE_CONSENT_POLICY_VERSION,
    visitorPolicyVersion: env.WEBSITE_VISITOR_POLICY_VERSION,
  } });
});

router.post('/consent', browserWrite, consentLimiter, async (request, response) => {
  const choice = intentSchema.parse(request.body);
  const preferences = choice.intent === 'accepted' ? ALL_OPTIONAL : choice.preferences || NO_OPTIONAL;
  const visitorOptIn = choice.visitorChoice === 'enable' ? true : choice.visitorChoice === 'disable' || choice.visitorAnalytics === false ? false : undefined;
  await saveConsent(request, response, choice.intent, preferences, visitorOptIn, choice.visitorPolicyVersion);
});

router.post('/consent/withdraw', browserWrite, consentLimiter, async (request, response) => {
  z.strictObject({}).parse(request.body);
  await saveConsent(request, response, 'withdrawn', NO_OPTIONAL);
});

router.post('/events/visitor', browserWrite, limiter('visitor-events', 1200), async (request, response) => {
  await recordVisitorEvent(request.cookies?.[VISITOR_COOKIE], currentConsent(request), visitorEventSchema.parse(request.body), {
    userAgent: request.get('user-agent'), country: request.get(VISITOR_GEO_HEADERS[0]), geoProof: request.get(VISITOR_GEO_HEADERS[1]),
  });
  response.sendStatus(204);
});

router.post('/events', browserWrite, limiter('events', 300), async (request, response) => {
  if (!currentConsent(request)?.analytics) {
    throw new HttpError(403, 'ANALYTICS_CONSENT_REQUIRED', 'Analytics consent is required.');
  }
  await recordConsentedView(optionalViewSchema.parse(request.body));
  response.sendStatus(204);
});

router.post('/internal/request', (request, _response, next) => {
  if (!aggregateStatsEnabled(env) || !safeEqual(request.get('x-website-analytics-key') || '', env.WEBSITE_ANALYTICS_INTERNAL_KEY)) {
    return next(new HttpError(404, 'NOT_FOUND', 'The requested resource was not found.'));
  }
  next();
}, limiter('server-requests', 600), async (request, response) => {
  await recordRequest(trafficSchema.parse(request.body));
  response.sendStatus(204);
});

router.get('/report', ...reportAccess, limiter('report', 120), async (request, response) => {
  const range = reportRangeSchema.parse(request.query);
  const date = new Date();
  const [report, visitorChoices] = await Promise.all([readPrivacyReport(range, date), readVisitorChoices(range, date)]);
  response.json({ ok: true, data: { ...report, visitorChoices, aggregateEnabled: aggregateStatsEnabled(env) } });
});

router.get('/report/visitors', ...reportAccess, limiter('visitor-report', 120), async (request, response) => {
  const { page, ...range } = visitorReportSchema.parse(request.query);
  response.json({ ok: true, data: await readVisitorReport(range, page) });
});

export default router;
