import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pageBucket, aggregateStatsEnabled, DEFAULT_POLICY_VERSION } from '../backend/src/config/website-privacy.mjs';
import { allowedView, loadConsent, sendAllowedView, sendVisitorActivity, sendVisitorView } from '../lib/website-consent-client.mjs';

test('cookie preferences recover from a transient API failure via a read-only retry', async (t) => {
  const data = { consent: null, policyVersion: DEFAULT_POLICY_VERSION, visitorPolicyVersion: 'test-policy' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, data }));
  fetch.mock.mockImplementationOnce(async () => Response.json({ ok: false }, { status: 503 }));
  assert.deepEqual(await loadConsent(), data);
  assert.equal(fetch.mock.callCount(), 2);
  assert.ok(fetch.mock.calls.every(({ arguments: [, options] }) => options.method === 'GET' && options.cache === 'no-store'));
});

test('cookie preferences fail closed on an invalid response and preserve aborts', async (t) => {
  const controller = new AbortController();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, data: { consent: { analytics: true }, policyVersion: DEFAULT_POLICY_VERSION } }));
  await assert.rejects(loadConsent(), /response was invalid/);
  assert.equal(fetch.mock.callCount(), 2);
  fetch.mock.mockImplementationOnce(async () => {
    controller.abort();
    return new Response(null, { status: 503 });
  });
  await assert.rejects(loadConsent({ signal: controller.signal }), /unavailable/);
  assert.equal(fetch.mock.callCount(), 3);
});

test('no optional page view is built before consent, after rejection, or after withdrawal', () => {
  const view = (consent) => allowedView(consent, '/', '', 'https://beltus.invalid', randomUUID());
  assert.equal(view(null), null);
  assert.equal(view({ necessary: true, analytics: false, marketing: true, performance: true }), null);
  assert.equal(view({ necessary: true, analytics: false }), null);
  assert.equal(view({ necessary: false, analytics: true }), null);
});

test('consented page views carry only a page bucket, source category, and per-event nonce', () => {
  const eventId = randomUUID();
  assert.deepEqual(allowedView({ necessary: true, analytics: true }, '/blog/private-slug', 'https://www.google.com/?q=private', 'https://beltus.invalid', eventId),
    { page: '/blog/[article]', source: 'search', eventId });
});

test('Visitor Analytics requires an independent choice and sends only allowlisted events', async (t) => {
  const eventId = randomUUID();
  const visit = (consent, path = '/about') => allowedView(consent, path, '', 'https://beltus.invalid', eventId, 'visitorAnalytics');
  assert.equal(visit({ necessary: true, analytics: true, marketing: true }), null);
  assert.equal(visit({ necessary: true, visitorAnalytics: false }), null);
  assert.equal(visit({ necessary: true, visitorAnalytics: true }, '/portal'), null);
  const event = visit({ necessary: true, analytics: false, visitorAnalytics: true });
  assert.deepEqual(event, { page: '/about', source: 'direct', eventId });
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  await sendVisitorView(event);
  await sendVisitorActivity('/about');
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [path, options] }) => [path, JSON.parse(options.body)]), [
    ['/api/v1/website/events/visitor', { ...event, kind: 'view' }],
    ['/api/v1/website/events/visitor', { page: '/about', kind: 'activity' }],
  ]);
});

test('a transient collection failure retries once with the same event nonce', async (t) => {
  const event = { eventId: randomUUID(), page: '/', source: 'direct' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  await sendAllowedView(event);
  assert.equal(fetch.mock.callCount(), 2);
  for (const { arguments: [path, options] } of fetch.mock.calls) {
    assert.equal(path, '/api/v1/website/events');
    assert.deepEqual(JSON.parse(options.body), event);
  }
});

test('denied or withdrawn consent prevents a failed submission from retrying', async (t) => {
  const event = { eventId: randomUUID(), page: '/', source: 'direct' };
  const controller = new AbortController();
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    queueMicrotask(() => controller.abort());
    return new Response(null, { status: 503 });
  });
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 403 }));
  await assert.rejects(sendAllowedView(event), /403/);
  await sendAllowedView(event, controller.signal);
  assert.equal(fetch.mock.callCount(), 2);
});

test('private, unknown, and parameterized URLs are excluded', () => {
  for (const path of ['/portal', '/api/v1/users', '/reset-password', '/?password=tag', '/blog/one?private=true']) assert.equal(pageBucket(path), null);
});

test('aggregate request collection fails closed when notice is absent, stale, or key is missing', () => {
  const review = { WEBSITE_AGGREGATE_STATS_ENABLED: 'true', WEBSITE_AGGREGATE_NOTICE_VERSION: DEFAULT_POLICY_VERSION, WEBSITE_ANALYTICS_INTERNAL_KEY: 'k'.repeat(32) };
  assert.equal(aggregateStatsEnabled({}), false);
  assert.equal(aggregateStatsEnabled({ ...review, WEBSITE_ANALYTICS_INTERNAL_KEY: '' }), false);
  assert.equal(aggregateStatsEnabled({ ...review, WEBSITE_CONSENT_POLICY_VERSION: 'new-version' }), false);
  assert.equal(aggregateStatsEnabled(review), true);
});
