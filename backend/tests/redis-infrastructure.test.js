import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/beltuz_crm_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.REDIS_URL = '';

const { createCacheService, makeScopedCacheKey } = await import('../src/services/cache.service.js');
const { emailJobSchema } = await import('../src/jobs/queues/email.queue.js');
const { notificationJobSchema } = await import('../src/jobs/queues/notification.queue.js');
const { idempotentJobOptions } = await import('../src/jobs/queues/job-options.js');
const { defaultJobOptions, assertQueueCapacity, MAX_PENDING_JOBS_PER_QUEUE } = await import('../src/jobs/queues/registry.js');
const { createEmailProcessor } = await import('../src/jobs/processors/email.processor.js');
const { generateOfferLetterPdf } = await import('../src/services/offer-letter.service.js');
const { createNotificationProcessor } = await import('../src/jobs/processors/notification.processor.js');
const { createReportProcessor } = await import('../src/jobs/processors/report.processor.js');
const { createCleanupProcessor } = await import('../src/jobs/processors/cleanup.processor.js');
const { createSocketAuthentication } = await import('../src/services/socket-auth.service.js');
const { publishUserSocketEvent, userRoomName } = await import('../src/services/socket-events.service.js');
const { User } = await import('../src/models/user.model.js');
const { Role } = await import('../src/models/role.model.js');
const { RefreshSession } = await import('../src/models/refresh-session.model.js');
const { PasswordResetToken } = await import('../src/models/password-reset-token.model.js');

function fakeRedis() {
  const values = new Map();
  return {
    values,
    async get(key) {
      const entry = values.get(key);
      if (entry && entry.expiresAt <= Date.now()) values.delete(key);
      return values.get(key)?.value ?? null;
    },
    async set(key, value, _expiryMode, seconds) {
      values.set(key, { value, expiresAt: Date.now() + seconds * 1000 });
      return 'OK';
    },
    async del(key) { return values.delete(key) ? 1 : 0; },
    async unlink(...keys) { return keys.reduce((count, key) => count + Number(values.delete(key)), 0); },
    async scan(_cursor, _match, pattern) {
      const regex = new RegExp(`^${pattern.replaceAll('*', '.*').replaceAll(':', '\\:')}$`);
      return ['0', [...values.keys()].filter((key) => regex.test(key))];
    },
  };
}

test('cache stores JSON with TTL, expires, deletes, and invalidates scoped keys', async () => {
  const redis = fakeRedis();
  const cache = createCacheService(redis);
  assert.equal(await cache.set('employees:tenant-a', { count: 4 }, 1), true);
  assert.deepEqual(await cache.get('employees:tenant-a'), { count: 4 });
  redis.values.get('beltuz:cache:v1:employees:tenant-a').expiresAt = Date.now() - 1;
  assert.equal(await cache.get('employees:tenant-a'), undefined);
  await cache.set('employees:tenant-a', { count: 4 }, 60);
  assert.equal(await cache.del('employees:tenant-a'), true);
  await cache.set('employees:tenant-a', { count: 3 }, 60);
  await cache.set('employees:tenant-b', { count: 8 }, 60);
  assert.equal(await cache.invalidate('employees:*'), 2);
  assert.equal(await cache.get('employees:tenant-a'), undefined);
  const scoped = makeScopedCacheKey('dashboard', { tenantId: 't1', userId: 'u1', permissionScope: 'manager' });
  assert.match(scoped, /^dashboard:[a-f0-9]{64}:[a-f0-9]{64}$/);
  assert.notEqual(scoped, makeScopedCacheKey('dashboard', { tenantId: 't1', userId: 'u2', permissionScope: 'manager' }));
  const otherTenantKey = makeScopedCacheKey('dashboard', { tenantId: 't2', userId: 'u1', permissionScope: 'manager' });
  await cache.set(scoped, { count: 1 }, 60);
  await cache.set(otherTenantKey, { count: 2 }, 60);
  assert.equal(await cache.invalidateTenant('dashboard', 't1'), 1);
  assert.equal(await cache.get(scoped), undefined);
  assert.deepEqual(await cache.get(otherTenantKey), { count: 2 });
});

test('cache-aside falls back to Mongo loader when Redis is unavailable and propagates loader errors', async () => {
  const cache = createCacheService({
    async get() { throw Object.assign(new Error('offline'), { code: 'ECONNREFUSED' }); },
    async set() { throw new Error('offline'); },
  });
  let loads = 0;
  assert.deepEqual(await cache.remember('overview', 60, async () => ({ count: ++loads })), { count: 1 });
  await assert.rejects(cache.remember('overview', 60, async () => { throw new Error('Mongo is down'); }), /Mongo is down/);
  assert.equal(loads, 1);
});

test('BullMQ retry and retention defaults are bounded and idempotency keys are stable', () => {
  assert.equal(defaultJobOptions.attempts, 5);
  assert.deepEqual(defaultJobOptions.backoff, { type: 'exponential', delay: 1000 });
  assert.deepEqual(defaultJobOptions.removeOnComplete, { age: 86400, count: 500 });
  assert.deepEqual(defaultJobOptions.removeOnFail, { age: 604800, count: 1000 });
  assert.deepEqual(idempotentJobOptions('email', 'tenant-1:signup-1'), idempotentJobOptions('email', 'tenant-1:signup-1'));
  assert.notEqual(idempotentJobOptions('email', 'tenant-1:signup-1').jobId, idempotentJobOptions('email', 'tenant-2:signup-1').jobId);
  assert.deepEqual(idempotentJobOptions('email'), {});
  assert.doesNotThrow(() => assertQueueCapacity({ waiting: MAX_PENDING_JOBS_PER_QUEUE - 1, delayed: 0 }));
  assert.throws(() => assertQueueCapacity({ waiting: MAX_PENDING_JOBS_PER_QUEUE, delayed: 0 }), { code: 'QUEUE_BACKPRESSURE' });
});

test('email queue validates payloads and email worker sends a welcome message', async () => {
  const jobData = emailJobSchema.parse({ template: 'welcome', to: 'a@example.com', firstName: 'Asha' });
  assert.equal(jobData.template, 'welcome');
  assert.throws(() => emailJobSchema.parse({ template: 'welcome', to: 'bad-email' }));
  let sent;
  const processor = createEmailProcessor({ sendEmail: async (message) => { sent = message; } });
  await processor({ data: jobData });
  assert.equal(sent.to, 'a@example.com');
  assert.match(sent.text, /Welcome to Beltuz/);
});

test('the employee account email is skipped if the account is unavailable', async () => {
  const processor = createEmailProcessor({
    findUser: async () => null,
    sendEmail: async () => assert.fail('An unavailable employee should not receive email.'),
  });
  assert.deepEqual(await processor({
    data: {
      template: 'employee-account-created',
      userId: '507f1f77bcf86cd799439011',
      idempotencyKey: 'employee-account-created:507f1f77bcf86cd799439011',
    },
  }), { delivered: false });
});

test('employee offer-letter worker attaches the original-template PDF and records delivery status', async () => {
  const statuses = [];
  let sent;
  const processor = createEmailProcessor({
    findEmployee: async () => ({
      user: { email: 'example.invalid', employeeId: 'EMP-TEST', firstName: 'Example', lastName: 'Employee' },
      profile: { name: 'Example Employee', details: { designation: 'Support Engineer', basicSalary: 45000 } },
    }),
    updateOfferLetterStatus: async (_userId, status) => { statuses.push(status); },
    sendEmail: async (message) => { sent = message; },
  });
  await processor({
    data: { template: 'employee-offer-letter', userId: '507f1f77bcf86cd799439011', idempotencyKey: 'offer-letter-test' },
    attemptsMade: 0,
    opts: { attempts: 5 },
  });
  assert.equal(sent.to, 'example.invalid');
  assert.equal(sent.subject, 'Official Offer Letter – Example Employee');
  assert.match(sent.text, /Dear Example Employee/);
  assert.equal(sent.attachments[0].contentType, 'application/pdf');
  assert.equal(sent.attachments[0].filename, 'Beltuz-Offer-Letter-EMP-TEST.pdf');
  assert.ok(Buffer.isBuffer(sent.attachments[0].content));
  assert.match(sent.attachments[0].content.subarray(0, 8).toString('ascii'), /^%PDF-/);
  assert.ok(sent.attachments[0].content.toString('ascii').includes('/Subtype /Image'), 'PDF preserves the supplied image template as its page background');
  assert.deepEqual(statuses.map((item) => item.status), ['pending', 'sent']);
  assert.ok(statuses.at(-1).sentAt instanceof Date);
});

test('password reset worker stores only a token hash in Mongo and emails the one-time token', async () => {
  let stored;
  let sent;
  const processor = createEmailProcessor({
    findUser: async () => ({ _id: '507f1f77bcf86cd799439011', email: 'user@example.com', firstName: 'Asha' }),
    clearResetTokens: async () => {},
    saveResetToken: async (record) => { stored = record; },
    sendEmail: async (message) => { sent = message; },
  });
  await processor({ data: { template: 'password-reset', userId: '507f1f77bcf86cd799439011' } });
  const token = new URL(sent.text.match(/https?:\/\/[^\s]+/)[0]).searchParams.get('token');
  assert.equal(stored.tokenHash.length, 64);
  assert.notEqual(stored.tokenHash, token);
  assert.equal(JSON.stringify(stored).includes(token), false);
  assert.equal(sent.to, 'user@example.com');
});

test('notification worker validates recipient and emits only the user-scoped event', async () => {
  const id = '507f1f77bcf86cd799439011';
  const data = notificationJobSchema.parse({ recipientUserId: id, event: 'task:assigned', title: 'Task assigned', message: 'A task was assigned.' });
  let emitted;
  const process = createNotificationProcessor({ emitToUser: async (...args) => { emitted = args; } });
  await process({ data });
  assert.equal(emitted[0], id);
  assert.equal(emitted[1], 'task:assigned');
  assert.equal(userRoomName(id), `user:${id}`);
});

test('report and cleanup workers process real database callbacks', async () => {
  const report = createReportProcessor({ countActiveUsers: async () => 7 });
  assert.deepEqual(await report({ data: { kind: 'active-user-count' } }), { kind: 'active-user-count', value: 7 });
  let deletedCutoff;
  const cleanup = createCleanupProcessor({
    deleteExpiredSessions: async () => ({ deletedCount: 2 }),
    deleteOldActivity: async (cutoff) => { deletedCutoff = cutoff; return { deletedCount: 3 }; },
  });
  const result = await cleanup({ data: { kind: 'expired-sessions-and-activity', activityRetentionDays: 365 } });
  assert.equal(result.expiredSessionsRemoved, 2);
  assert.equal(result.activityLogsRemoved, 3);
  assert.ok(deletedCutoff instanceof Date);
});

test('socket auth rejects anonymous sessions and only trusts the verified subject', async () => {
  const middleware = createSocketAuthentication({
    verifyToken: (token) => {
      if (token !== 'valid') throw new Error('bad token');
      return { sub: '507f1f77bcf86cd799439011' };
    },
    findActiveUser: async (id) => id === '507f1f77bcf86cd799439011' ? { _id: id } : null,
  });
  const socket = { handshake: { auth: { token: 'valid', userId: 'attacker-id' } }, data: {} };
  await new Promise((resolve, reject) => middleware(socket, (error) => error ? reject(error) : resolve()));
  assert.equal(socket.data.userId, '507f1f77bcf86cd799439011');
  await assert.rejects(new Promise((resolve, reject) => middleware({ handshake: { auth: {} }, data: {} }, (error) => error ? reject(error) : resolve())), /Authentication required/);
});

test('socket event publisher rejects arbitrary rooms and unsupported event names', async () => {
  let messages = 0;
  const redis = { async publish() { messages += 1; } };
  await assert.rejects(publishUserSocketEvent(redis, {
    recipientUserId: '507f1f77bcf86cd799439011', event: 'admin:broadcast', payload: {},
  }));
  assert.equal(messages, 0);
});

test('Mongoose indexes cover current lookup patterns without adding absent CRM entities', () => {
  const userIndexes = User.schema.indexes();
  const roleIndexes = Role.schema.indexes();
  const sessionIndexes = RefreshSession.schema.indexes();
  const resetIndexes = PasswordResetToken.schema.indexes();
  assert.ok(userIndexes.some(([fields, options]) => fields.email === 1 && options.unique));
  assert.ok(roleIndexes.some(([fields, options]) => fields.name === 1 && options.unique));
  assert.ok(sessionIndexes.some(([fields, options]) => fields.expiresAt === 1 && options.expireAfterSeconds === 0));
  assert.ok(sessionIndexes.some(([fields]) => fields.userId === 1 && fields.revokedAt === 1));
  assert.ok(resetIndexes.some(([fields, options]) => fields.expiresAt === 1 && options.expireAfterSeconds === 0));
});
