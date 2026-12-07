import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeSentryEnvelope, sentryOptions } from '../src/config/sentry-privacy.mjs';
import { createSocketAuthentication } from '../src/services/socket-auth.service.js';

test('Sentry envelopes keep diagnostics and remove user-controlled payloads', () => {
  const secret = 'private-customer@example.com';
  const traceId = 'a'.repeat(32);
  const spanId = 'b'.repeat(16);
  const envelope = [{ trace: { trace_id: traceId, transaction: `/reset-password?token=${secret}`, user_segment: secret } }, [
    [{ type: 'event' }, {
      environment: 'test',
      request: { headers: { authorization: secret, cookie: secret }, data: { password: secret } },
      user: { email: secret, ip_address: secret },
      breadcrumbs: [{ message: secret }],
      extra: { jobData: secret },
      exception: { values: [{
        type: 'TypeError', value: secret, mechanism: { handled: false, data: { secret } },
        stacktrace: { frames: [{
          filename: `/Users/private-name/Beltus/backend/src/server.js?token=${secret}`,
          function: 'startServer', vars: { secret }, context_line: secret,
        }] },
      }] },
      tags: { component: 'backend', source: 'express', customer: secret },
      contexts: { trace: { trace_id: traceId, span_id: spanId, data: { secret } }, customer: { secret } },
    }],
    [{ type: 'transaction' }, {
      type: 'transaction', transaction: `GET /api/v1/clients/${secret}`,
      spans: [{ op: 'db.mongodb', description: `find user ${secret}`, span_id: spanId, data: { query: secret } }],
    }],
    [{ type: 'profile_chunk' }, {
      environment: 'test', profiler_id: traceId, measurements: { secret },
      profile: {
        frames: [{ file: `/Users/private-name/Beltus/backend/src/server.js?token=${secret}`, function: secret, lineno: 1 }],
        samples: [{ stack_id: 0, timestamp: 1, thread_id: secret }],
        stacks: [[0]],
      },
    }],
    [{ type: 'attachment' }, secret],
    [{ type: 'log' }, { message: secret }],
    [{ type: 'span' }, { attributes: { secret } }],
  ]];

  sanitizeSentryEnvelope(envelope);
  assert.equal(envelope[1].length, 3);
  assert.doesNotMatch(JSON.stringify(envelope), /private-customer|private-name|authorization|"password"|cookie|breadcrumbs/);
  const [exception, transaction, profile] = envelope[1].map(([, item]) => item);
  assert.equal(exception.exception.values[0].stacktrace.frames[0].filename, 'app:///backend/src/server.js');
  assert.equal(exception.exception.values[0].mechanism.handled, false);
  assert.equal(exception.contexts.trace.trace_id, traceId);
  assert.equal(transaction.transaction, 'GET /api/v1/clients');
  assert.equal(transaction.spans[0].op, 'db.mongodb');
  assert.equal(profile.profile.frames[0].file, 'app:///backend/src/server.js');
  assert.equal(profile.profile.samples[0].thread_id, '0');
});

test('Sentry rates default conservatively and reject invalid overrides', () => {
  const options = sentryOptions({ nodeEnv: 'production', traces: '99', release: 'invalid', component: 'backend' });
  assert.equal(options.tracesSampleRate, 0.05);
  assert.equal(options.release, undefined);
  assert.equal(options.dataCollection.httpHeaders, false);
  assert.equal(sentryOptions({ nodeEnv: 'development', traces: '0' }).tracesSampleRate, 0);
});

test('Sentry preserves matching source-map debug IDs while stripping private URLs', () => {
  const debugId = '12345678-1234-1234-1234-123456789abc';
  const chunk = 'https://private-preview.example/_next/static/chunks/app/page-abc.js';
  const envelope = [{}, [[{ type: 'event' }, {
    exception: { values: [{ stacktrace: { frames: [{
      filename: `${chunk}?token=private-token`, lineno: 1, colno: 40,
    }] } }] },
    debug_meta: { images: [
      { type: 'sourcemap', code_file: chunk, debug_id: debugId },
      { type: 'sourcemap', code_file: 'https://private-preview.example/api/auth', debug_id: debugId },
    ] },
  }]]];

  sanitizeSentryEnvelope(envelope);
  const payload = envelope[1][0][1];
  const file = payload.exception.values[0].stacktrace.frames[0].filename;
  assert.equal(file, 'app:///_next/static/chunks/app/page-abc.js');
  assert.deepEqual(payload.debug_meta.images, [{ type: 'sourcemap', code_file: file, debug_id: debugId }]);
  assert.doesNotMatch(JSON.stringify(payload), /private-preview|private-token/);
});

test('socket monitoring reports a lookup failure while invalid credentials stay quiet', async () => {
  const reports = [];
  const failure = new Error('Database not available');
  const authenticate = createSocketAuthentication({
    verifyToken(token) {
      if (token === 'invalid') throw new Error('Invalid token');
      return { sub: '507f1f77bcf86cd799439011' };
    },
    async findActiveUser() { throw failure; },
    onLookupError(error) { reports.push(error); },
  });
  for (const token of ['invalid', 'verified']) {
    await authenticate({ handshake: { auth: { token } }, data: {} }, (error) => {
      assert.equal(error.message, 'Invalid session');
    });
  }
  assert.deepEqual(reports, [failure]);
});
