import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';

const testMongo = process.env.WEBSITE_TEST_MONGO_URI;
if (testMongo && !/^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?(?:\?|$)/.test(testMongo)) {
  throw new Error('Use an isolated loopback MongoDB test server.');
}
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: testMongo || 'mongodb://127.0.0.1:27017',
  MONGODB_DB_NAME: `beltus_privacy_test_${randomUUID().replaceAll('-', '')}`,
  JWT_ACCESS_SECRET: 'website-test-access-secret-never-use-in-production',
  JWT_REFRESH_SECRET: 'website-test-refresh-secret-never-use-in-production',
  REDIS_URL: '',
  FRONTEND_ORIGIN: 'http://localhost:3151',
  COOKIE_SECURE: 'false',
  COOKIE_SAME_SITE: 'lax',
  WEBSITE_CONSENT_POLICY_VERSION: 'test-v2',
  WEBSITE_AGGREGATE_STATS_ENABLED: 'false',
  WEBSITE_AGGREGATE_NOTICE_VERSION: 'test-v2',
  WEBSITE_ANALYTICS_INTERNAL_KEY: 'test-internal-key-never-use-in-production',
  WEBSITE_ANALYTICS_RETENTION_DAYS: '30',
  WEBSITE_CONSENT_RETENTION_DAYS: '90',
  WEBSITE_VISITOR_RETENTION_DAYS: '30',
  WEBSITE_VISITOR_GEO_KEY: 'visitor-test-ingress-key-not-for-production',
});

const { env } = await import('../src/config/env.js');
const { NO_OPTIONAL, CONSENT_MAX_AGE, VISITOR_COOKIE } = await import('../src/config/website-privacy.mjs');
const { signConsent, readConsent, bucketExpiration, startOfDay, recordRequest, readPrivacyReport } = await import('../src/services/website-privacy.service.js');
const { CookieConsent } = await import('../src/models/cookie-consent.model.js');
const { WebsiteAnalytics, AnalyticsReceipt } = await import('../src/models/website-analytics.model.js');
const { VisitorGrant, VisitorSession, VisitorDecision } = await import('../src/models/website-visitor.model.js');
const { coarseDevice, trustedCountry, readVisitorReport, recordVisitorEvent } = await import('../src/services/website-visitor.service.js');

function countryProof(country, date = new Date()) {
  const timestamp = Math.floor(date.getTime() / 1000);
  const proof = createHmac('sha256', env.WEBSITE_VISITOR_GEO_KEY).update(`beltus-visitor-country/v1:${timestamp}:${country}`).digest('hex');
  return `${timestamp}.${proof}`;
}

test('signed preferences enforce version, age, integrity and necessary cookies', () => {
  const clock = Date.now();
  const state = { ...NO_OPTIONAL, analytics: true, policyVersion: env.WEBSITE_CONSENT_POLICY_VERSION, recordedAt: clock };
  const cookie = signConsent(state);
  assert.deepEqual(readConsent(cookie, clock), { ...state, necessary: true });
  assert.equal(readConsent(cookie, clock + CONSENT_MAX_AGE), null);
  assert.equal(readConsent(signConsent({ ...state, policyVersion: 'old' }), clock), null);
  assert.equal(readConsent(signConsent({ ...state, necessary: false }), clock), null);
  assert.equal(readConsent(cookie.replace(/^./, 'x'), clock), null);
});

test('analytics, consent, and deduplication collections have automatic expiry indexes', () => {
  for (const model of [CookieConsent, WebsiteAnalytics, AnalyticsReceipt, VisitorGrant, VisitorSession, VisitorDecision]) {
    assert(model.schema.indexes().some(([fields, options]) => fields.expiresAt === 1 && options.expireAfterSeconds === 0));
    assert(!model.schema.path('ip'));
    assert(!model.schema.path('userAgent'));
  }
  assert.equal(bucketExpiration(startOfDay(new Date('2026-12-07T20:00:00Z')), 30).toISOString(), '2027-01-06T00:00:00.000Z');
});

test('visitor metadata uses coarse families and accepts only an authenticated country code', () => {
  assert.deepEqual(coarseDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605 Version/17 Mobile/15 Safari/604'), {
    device: 'Mobile', os: 'iOS', browser: 'Safari',
  });
  assert.deepEqual(coarseDevice('Mozilla/5.0 (Linux; Android 14; tablet) Chrome/123 Safari/537'), { device: 'Tablet', os: 'Android', browser: 'Chrome' });
  assert.equal(trustedCountry('GB', countryProof('GB')), 'GB');
  assert.equal(trustedCountry('US', countryProof('GB')), undefined);
  assert.equal(trustedCountry('GB', countryProof('GB', new Date(Date.now() - 65_000))), undefined);
  assert.equal(trustedCountry('GB', env.WEBSITE_VISITOR_GEO_KEY), undefined);
  assert.equal(trustedCountry('GB', 'untrusted'), undefined);
  assert.equal(trustedCountry('T1', env.WEBSITE_VISITOR_GEO_KEY), undefined);
  assert.equal(trustedCountry('ZZ', countryProof('ZZ')), undefined);
  assert.equal(trustedCountry('London', env.WEBSITE_VISITOR_GEO_KEY), undefined);
});

test('consent, withdrawal, permissions, and traffic reports work with MongoDB', { skip: !testMongo }, async (t) => {
  const mongoose = (await import('mongoose')).default;
  const jwt = (await import('jsonwebtoken')).default;
  const { app } = await import('../src/app.js');
  const { User } = await import('../src/models/user.model.js');
  const { Role } = await import('../src/models/role.model.js');
  await mongoose.connect(testMongo, { dbName: env.MONGODB_DB_NAME, serverSelectionTimeoutMS: 3000 });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const root = `http://127.0.0.1:${server.address().port}/api/v1/website`;
  const cookieFrom = (response) => response.headers.getSetCookie()[0]?.split(';')[0];
  const post = (path, body, cookie, extra) => fetch(root + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: env.FRONTEND_ORIGIN, ...(cookie && { cookie }), ...extra },
    body: JSON.stringify(body),
  });
  const report = (token, query = 'days=7') => fetch(`${root}/report?${query}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const view = { eventId: randomUUID(), page: '/', source: 'direct' };

  async function tokenFor(roleName, permissions, employeeId) {
    const role = await Role.create({ name: roleName, permissions });
    const user = await User.create({ employeeId, email: `${employeeId}@example.invalid`, firstName: 'Test', lastName: 'Account', passwordHash: 'synthetic', roles: [role._id] });
    return jwt.sign({}, env.JWT_ACCESS_SECRET, { subject: String(user._id), issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m' });
  }

  try {
    assert.equal((await (await fetch(root+'/consent')).json()).data.consent, null);
    assert.equal((await post('/events', view)).status, 403);
    assert.equal((await report()).status, 401);
    assert.equal((await report(await tokenFor('Employee', [], 'TEST-EMPLOYEE'))).status, 403);
    assert.equal((await report(await tokenFor('Delegated Role', ['system.manage'], 'TEST-DELEGATE'))).status, 403);
    const admin = await tokenFor('Super Admin', ['system.manage'], 'TEST-ADMIN');
    await Role.updateOne({ name: 'Super Admin' }, { $set: { permissions: [] } });
    assert.equal((await report(admin)).status, 403);
    await Role.updateOne({ name: 'Super Admin' }, { $set: { permissions: ['system.manage'] } });
    const empty = await report(admin, 'days=1');
    assert.equal(empty.status, 200);
    assert.equal(empty.headers.get('cache-control'), 'private, no-store');
    const { ok, data: emptyReport } = await empty.json();
    assert.equal(ok, true);
    assert.equal(emptyReport.aggregateEnabled, false);
    assert.equal(emptyReport.from, emptyReport.to);
    assert.equal(emptyReport.to, emptyReport.today);
    assert.deepEqual(emptyReport.traffic, { timeseries: [], pages: [], sources: [] });
    assert.deepEqual(emptyReport.consent, []);

    const reject = await post('/consent', { intent: 'rejected' });
    assert.deepEqual((await reject.json()).data.consent.analytics, false);
    assert.equal((await post('/events', view, cookieFrom(reject))).status, 403);
    assert.equal((await post('/consent', { intent: 'accepted' }, null, { origin: 'https://unrelated.invalid' })).status, 403);

    const allow = await post('/consent', { intent: 'customized', preferences: { ...NO_OPTIONAL, analytics: true } }, cookieFrom(reject));
    assert.equal(allow.status, 200);
    const allowedCookie = cookieFrom(allow);
    assert.equal((await (await fetch(root+'/consent', { headers: { cookie: allowedCookie } })).json()).data.consent.analytics, true);
    for (let attempt = 0; attempt < 2; attempt++) assert.equal((await post('/events', view, allowedCookie)).status, 204);
    assert.equal((await post('/events', { ...view, page: '/reset-password?token=secret' }, allowedCookie)).status, 422);

    const withdrawal = await post('/consent/withdraw', {}, allowedCookie);
    assert.equal((await withdrawal.json()).data.consent.analytics, false);
    assert.equal((await post('/events', view, cookieFrom(withdrawal))).status, 403);
    assert.equal((await post('/internal/request', { page: '/', source: 'search' })).status, 404);
    assert.equal((await post('/internal/request', { page: '/', source: 'search' }, null, {
      'x-website-analytics-key': env.WEBSITE_ANALYTICS_INTERNAL_KEY,
    })).status, 404);
    assert.equal(await WebsiteAnalytics.countDocuments({ kind: 'server_request' }), 0);

    // Reproduce a retained server bucket and an older bucket with no dimensions.
    const day = new Date(emptyReport.today);
    const dateAgo = (days) => new Date(day.getTime() - days * 86_400_000);
    const dateOnly = (date) => date.toISOString().slice(0, 10);
    await recordRequest({ page: '/about', source: 'search' }, dateAgo(1));
    await recordRequest({ page: '/about', source: 'search' }, dateAgo(8));
    await WebsiteAnalytics.collection.insertOne({ _id: 'older-missing-dimensions', day: dateAgo(1), kind: 'consented_view', count: 2, expiresAt: bucketExpiration(day, 1) });
    await WebsiteAnalytics.collection.insertOne({ _id: 'missing-retention', day, kind: 'consented_view', page: '/', source: 'direct', count: 50 });
    for (let attempt = 0; attempt < 30 && await CookieConsent.countDocuments() < 3; attempt++) await new Promise((resolve) => setTimeout(resolve, 25));
    const payload = (await (await report(admin)).json()).data;
    assert.deepEqual(payload.traffic.timeseries.filter(({ _id }) => _id.kind === 'consented_view'), [
      { _id: { day: dateAgo(1).toISOString(), kind: 'consented_view' }, count: 2 },
      { _id: { day: day.toISOString(), kind: 'consented_view' }, count: 1 },
    ]);
    assert.deepEqual(payload.traffic.pages.map(({ _id, count }) => [_id.kind, _id.page, count]), [
      ['consented_view', '/', 1], ['server_request', '/about', 1],
    ]);
    assert.deepEqual(payload.traffic.sources.map(({ _id }) => _id.source).sort(), ['direct', 'search']);
    assert.equal(payload.consent.reduce((count, row) => count + row.count, 0), 3);
    assert.equal((await AnalyticsReceipt.countDocuments()), 1);
    assert.doesNotMatch(JSON.stringify(payload), /@example\.invalid|secret/);

    const todayQuery = (await (await report(admin, 'days=1')).json()).data;
    assert.equal(todayQuery.traffic.timeseries.length, 1);
    const monthQuery = (await (await report(admin, 'days=30')).json()).data;
    assert.equal(monthQuery.traffic.pages.find(({ _id }) => _id.kind === 'server_request').count, 2);
    const yesterday = dateOnly(dateAgo(1));
    const custom = (await (await report(admin, `from=${yesterday}&to=${yesterday}`)).json()).data;
    assert.equal(custom.to, dateAgo(1).toISOString());
    assert.equal(custom.traffic.timeseries.length, 2);
    assert.equal(custom.traffic.pages.length, 1);
    assert.deepEqual(custom.consent, []);
    for (const range of [
      `from=${dateOnly(day)}&to=${yesterday}`, `from=${yesterday}&to=${dateOnly(dateAgo(-1))}`,
      `from=${dateOnly(dateAgo(90))}&to=${dateOnly(day)}`, 'from=2026-02-30&to=2026-03-01', 'from=2026-02-28', 'days=2',
    ]) {
      const invalid = await report(admin, range);
      assert.equal(invalid.status, 422, range);
      assert.equal((await invalid.json()).ok, false);
    }
    const afterLocalMidnight = new Date(`${dateOnly(dateAgo(-1))}T01:00:00+05:30`);
    const utcReport = await readPrivacyReport({ days: 1 }, afterLocalMidnight);
    assert.equal(utcReport.today, day.toISOString());

    const aggregate = t.mock.method(WebsiteAnalytics, 'aggregate', async () => { throw new Error('Test database failure'); });
    try {
      const failed = await report(admin);
      assert.equal(failed.status, 500);
      assert.equal((await failed.json()).error.code, 'INTERNAL_ERROR');
    } finally {
      aggregate.mock.restore();
    }

    const visitors = (token, query = 'days=7') => fetch(`${root}/report/visitors?${query}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    assert.equal((await visitors()).status, 401);
    assert.equal((await visitors(await tokenFor('Customer', [], 'TEST-CUSTOMER'))).status, 403);
    assert.equal((await visitors(await tokenFor('Report reviewer', ['system.manage'], 'TEST-REPORTER'))).status, 403);
    assert.equal((await visitors(admin, 'days=1&page=0')).status, 422);
    assert.equal((await (await visitors(admin)).json()).data.summary.uniqueVisitors, 0);
    const aggregateOnly = await post('/consent', { intent: 'accepted' });
    assert.equal((await aggregateOnly.clone().json()).data.consent.visitorAnalytics, false);
    assert.equal(aggregateOnly.headers.getSetCookie().length, 1);
    const visitorEvent = { ...view, eventId: randomUUID(), kind: 'view' };
    assert.equal((await post('/events/visitor', visitorEvent, cookieFrom(aggregateOnly))).status, 403);
    assert.equal(await VisitorGrant.countDocuments(), 0);
    const legacyChoice = { intent: 'customized', preferences: NO_OPTIONAL, visitorAnalytics: true, visitorPolicyVersion: env.WEBSITE_VISITOR_POLICY_VERSION };
    assert.equal((await (await post('/consent', legacyChoice)).json()).data.consent.visitorAnalytics, false);
    assert.equal(await VisitorGrant.countDocuments(), 0);
    const visitorChoice = { intent: 'customized', preferences: NO_OPTIONAL, visitorChoice: 'enable', visitorPolicyVersion: env.WEBSITE_VISITOR_POLICY_VERSION };
    assert.equal((await post('/consent', { ...visitorChoice, visitorPolicyVersion: 'old' })).status, 422);
    const visitorGrant = await post('/consent', visitorChoice);
    assert.equal(visitorGrant.status, 200);
    const visitorCookies = visitorGrant.headers.getSetCookie().map((entry) => entry.split(';')[0]).join('; ');
    const visitorToken = visitorCookies.split('; ').find((entry) => entry.startsWith(`${VISITOR_COOKIE}=`)).split('=')[1];
    assert.match(visitorGrant.headers.getSetCookie()[0], /HttpOnly/i);
    assert.equal((await visitorGrant.json()).data.consent.visitorAnalytics, true);
    assert.equal(await VisitorGrant.countDocuments(), 1);
    assert.equal((await post('/events', view, visitorCookies)).status, 403);
    assert.equal((await post('/events/visitor', { ...visitorEvent, ip: '192.0.2.1' }, visitorCookies)).status, 422);
    assert.equal((await post('/events/visitor', { ...visitorEvent, page: '/portal' }, visitorCookies)).status, 422);
    assert.equal((await post('/events/visitor', { kind: 'activity', page: '/' }, visitorCookies)).status, 204);
    assert.equal(await VisitorSession.countDocuments(), 0);
    const metadata = { 'user-agent': 'iPhone Version/17 Mobile Safari/604', 'x-beltus-country': 'GB', 'x-beltus-geo-proof': countryProof('GB') };
    const duplicate = await Promise.all([0, 1].map(() => post('/events/visitor', visitorEvent, visitorCookies, metadata)));
    assert.deepEqual(duplicate.map(({ status }) => status), [204, 204]);
    const firstVisit = await VisitorSession.findOne().lean();
    assert.equal(firstVisit.pageViews, 1);
    assert.equal(firstVisit.country, 'GB');
    assert.match(firstVisit.visitorId, /^VIS-[a-f0-9-]{36}$/);
    const visitorState = { ...NO_OPTIONAL, policyVersion: env.WEBSITE_CONSENT_POLICY_VERSION };
    const later = (minutes) => new Date(firstVisit.startedAt.getTime() + minutes * 60_000);
    await recordVisitorEvent(visitorToken, visitorState, { kind: 'activity', page: '/' }, {}, later(1));
    await recordVisitorEvent(visitorToken, visitorState, { ...visitorEvent, eventId: randomUUID(), page: '/about' }, {}, later(2));
    await recordVisitorEvent(visitorToken, visitorState, { ...visitorEvent, eventId: randomUUID() }, { country: 'US', geoProof: 'untrusted' }, later(33));
    const detailed = await readVisitorReport({ days: 7 }, 1, later(34));
    assert.deepEqual(detailed.summary, { sessions: 2, pageViews: 3, averageDurationMs: 60_000, uniqueVisitors: 1, newVisitors: 1, returningVisitors: 1 });
    assert.equal(detailed.rows[1].durationMs, 120_000);
    assert.deepEqual(detailed.rows[1].pages.map(({ page, count }) => ({ page, count })), [{ page: '/', count: 1 }, { page: '/about', count: 1 }]);
    assert.equal(detailed.rows[0].country, undefined);
    assert.equal(detailed.rows[0].visitorId, detailed.rows[1].visitorId);
    assert.equal(detailed.rows[0].visitorPolicyVersion, env.WEBSITE_VISITOR_POLICY_VERSION);
    assert.equal((await readVisitorReport({ from: yesterday, to: yesterday }, 1, later(34))).summary.sessions, 0);
    assert.equal((await (await visitors(admin, 'days=7&page=2')).json()).data.rows.length, 0);
    assert.doesNotMatch(JSON.stringify(detailed), /192\.0\.2\.1|@example\.invalid|Version\/17/);
    assert(!JSON.stringify(detailed).includes(visitorToken));

    await recordVisitorEvent(visitorToken, visitorState, { kind: 'activity', page: '/private-ignored' }, {}, later(64));
    assert.equal(await VisitorSession.countDocuments(), 2);
    await recordVisitorEvent(visitorToken, visitorState, { kind: 'activity', page: '/' }, {}, later(65));
    const resumed = await readVisitorReport({ days: 7 }, 1, later(66));
    assert.equal(resumed.summary.sessions, 3);
    assert.equal(resumed.summary.pageViews, 3);
    assert.equal(resumed.rows[0].durationMs, 0);
    assert.equal(resumed.rows[0].entryPage, '/');
    assert.deepEqual(resumed.rows[0].pages, []);
    const expiredAt = new Date(firstVisit.expiresAt.getTime() + 1);
    assert.equal((await readVisitorReport({ days: 90 }, 1, expiredAt)).summary.sessions, 0);
    await assert.rejects(recordVisitorEvent(visitorToken, visitorState, { ...visitorEvent, eventId: randomUUID() }, {}, expiredAt), { code: 'VISITOR_CONSENT_REQUIRED' });

    const revoke = await post('/consent/withdraw', {}, visitorCookies);
    assert.equal(revoke.status, 200);
    assert.equal((await revoke.json()).data.consent.visitorAnalytics, false);
    assert.equal((await post('/events/visitor', { ...visitorEvent, eventId: randomUUID() }, visitorCookies)).status, 403);
    assert.equal(await VisitorGrant.countDocuments(), 0);
    assert.equal(await VisitorSession.countDocuments(), 0);
    assert.equal((await (await visitors(admin)).json()).data.choices.find(({ _id }) => _id === 'withdrawn')?.count, 1);
    assert.deepEqual((await (await report(admin)).json()).data.traffic, payload.traffic);
    const staleSave = await post('/consent', legacyChoice, visitorCookies);
    assert.equal((await staleSave.json()).data.consent.visitorAnalytics, false);
    assert.equal(await VisitorGrant.countDocuments(), 0);

    const secondGrant = await post('/consent', visitorChoice);
    const secondCookies = secondGrant.headers.getSetCookie().map((entry) => entry.split(';')[0]).join('; ');
    assert.equal((await post('/events/visitor', { ...visitorEvent, eventId: randomUUID() }, secondCookies)).status, 204);
    const counter = t.mock.method(VisitorDecision, 'updateOne', async () => { throw new Error('Counter store unavailable'); });
    try {
      const [rejected, concurrentEvent] = await Promise.all([
        post('/consent', { intent: 'rejected' }, secondCookies),
        post('/events/visitor', { ...visitorEvent, eventId: randomUUID() }, secondCookies),
      ]);
      assert.equal(rejected.status, 200);
      assert([204, 403].includes(concurrentEvent.status));
      const rejectedState = (await rejected.json()).data.consent;
      for (const key of ['analytics', 'performance', 'marketing', 'visitorAnalytics']) assert.equal(rejectedState[key], false);
      assert.equal((await post('/events/visitor', { ...visitorEvent, eventId: randomUUID() }, secondCookies)).status, 403);
      assert.equal(await VisitorGrant.countDocuments(), 0);
      assert.equal(await VisitorSession.countDocuments(), 0);
    } finally { counter.mock.restore(); }

    // Filling the public consent budget must never turn opt-in into an unbounded write path.
    const activeBeforeLimit = await post('/consent', visitorChoice);
    const cookiesBeforeLimit = activeBeforeLimit.headers.getSetCookie().map((entry) => entry.split(';')[0]).join('; ');
    assert.equal(await VisitorGrant.countDocuments(), 1);
    for (let batch = 0; batch < 7; batch++) {
      const invalidChoices = await Promise.all(Array.from({ length: 50 }, () => post('/consent', {})));
      assert(invalidChoices.every(({ status }) => status === 422));
    }
    assert.equal((await post('/consent', visitorChoice)).status, 429);
    assert.equal((await post('/consent/withdraw', {}, cookiesBeforeLimit)).status, 200);
    assert.equal(await VisitorGrant.countDocuments(), 0);

    await WebsiteAnalytics.updateMany({}, { $set: { expiresAt: new Date(0) } });
    assert.deepEqual((await (await report(admin)).json()).data.traffic.pages, []);
    const indexes = await WebsiteAnalytics.listIndexes();
    assert(indexes.some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0));
    if (process.env.WEBSITE_TEST_FAST_TTL === 'true') {
      await CookieConsent.updateMany({}, { $set: { expiresAt: new Date(0) } });
      await AnalyticsReceipt.updateMany({}, { $set: { expiresAt: new Date(0) } });
      const remaining = async () => (await Promise.all([CookieConsent, WebsiteAnalytics, AnalyticsReceipt].map((model) => model.countDocuments()))).reduce((sum, value) => sum + value, 0);
      for (let attempt = 0; attempt < 40 && await remaining(); attempt++) await new Promise((resolve) => setTimeout(resolve, 150));
      assert.equal(await remaining(), 0);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
