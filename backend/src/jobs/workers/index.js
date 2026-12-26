import { reportFileWorkerReady } from '../../services/private-file-migration.service.js';
import Redis from 'ioredis';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { connectDatabase, disconnectDatabase, isDatabaseReady } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { captureOperationalError, flushMonitoring } from '../../config/sentry.js';
import { ActivityLog } from '../../models/activity-log.model.js';
import { RefreshSession } from '../../models/refresh-session.model.js';
import { User } from '../../models/user.model.js';
import { publishUserSocketEvent } from '../../services/socket-events.service.js';
import { closeQueues, getQueue, QUEUE_NAMES } from '../queues/registry.js';
import { enqueuePendingClientEmails, enqueuePendingEmployeeInvitations } from '../../services/client-quote-delivery.service.js';
import { enqueuePendingPayslips } from '../../services/payroll-delivery.service.js';
import { createEmailProcessor } from '../processors/email.processor.js';
import { createNotificationProcessor } from '../processors/notification.processor.js';
import { createReportProcessor } from '../processors/report.processor.js';
import { createCleanupProcessor } from '../processors/cleanup.processor.js';
import { createManagedWorker } from './worker-factory.js';

export async function startWorkers({ manageDatabase = true } = {}) {
  if (!env.REDIS_URL) throw new Error('Set REDIS_URL before starting workers.');
  if (manageDatabase) await connectDatabase();

  await getQueue(QUEUE_NAMES.cleanup).upsertJobScheduler(
    'daily-expired-session-and-activity-cleanup',
    { every: 24 * 60 * 60 * 1000 },
    { name: 'expired-sessions-and-activity', data: { kind: 'expired-sessions-and-activity', activityRetentionDays: 365 } },
  );

  const eventPublisher = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, connectionName: 'beltuz-worker-socket-publisher' });
  eventPublisher.on('error', (error) => {
    logger.error('Socket event publisher error', { code: error.code || 'UNKNOWN' });
    captureOperationalError(error, { source: 'socket', operation: 'redis-publisher', throttleKey: 'bullmq-infrastructure' });
  });
  const managed = [
    createManagedWorker(QUEUE_NAMES.email, createEmailProcessor(), { concurrency: 5 }),
    createManagedWorker(QUEUE_NAMES.notification, createNotificationProcessor({
      emitToUser: (recipientUserId, event, payload) => publishUserSocketEvent(eventPublisher, { recipientUserId, event, payload }),
    }), { concurrency: 10 }),
    createManagedWorker(QUEUE_NAMES.report, createReportProcessor({
      countActiveUsers: () => User.countDocuments({ isActive: true, deletedAt: null }).setOptions({ maxTimeMS: 5000 }),
    }), { concurrency: 2 }),
    createManagedWorker(QUEUE_NAMES.cleanup, createCleanupProcessor({
      deleteExpiredSessions: (now) => RefreshSession.deleteMany({ expiresAt: { $lte: now } }),
      deleteOldActivity: (cutoff) => ActivityLog.deleteMany({ createdAt: { $lt: cutoff } }),
    }), { concurrency: 1 }),
  ];

  logger.info('BullMQ workers started', { queues: Object.values(QUEUE_NAMES) });
  let payrollSweep;
  const sweepPayslips = () => {
    payrollSweep ??= Promise.allSettled([
      enqueuePendingPayslips(), enqueuePendingClientEmails(), enqueuePendingEmployeeInvitations(),
      isReady() && reportFileWorkerReady(),
    ]).then((results) => {
      if (results.some(({ status }) => status === 'rejected')) logger.error('Worker maintenance will retry.');
    }).finally(() => { payrollSweep = undefined; });
  };
  const payrollTimer = setInterval(sweepPayslips, 30_000);
  payrollTimer.unref();
  sweepPayslips();
  let closing;
  async function close() {
    if (closing) return closing;
    closing = (async () => {
      clearInterval(payrollTimer);
      await payrollSweep;
      await Promise.allSettled(managed.map(async ({ worker, connection }) => {
        await worker.close();
        await connection.quit();
      }));
      const connections = [eventPublisher.quit()];
      if (manageDatabase) connections.push(closeQueues(), disconnectDatabase());
      await Promise.allSettled(connections);
      logger.info('BullMQ workers stopped');
    })();
    return closing;
  }
  function isReady() {
    return isDatabaseReady()
      && eventPublisher.status === 'ready'
      && managed.every(({ worker, connection }) => worker.isRunning() && connection.status === 'ready');
  }
  return { close, isReady, workers: managed.map(({ worker }) => worker) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runtime = await startWorkers();
  const healthServer = env.WORKER_HEALTH_PORT ? createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/ready') {
      response.writeHead(404).end();
      return;
    }
    const ready = runtime.isReady();
    response.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: ready }));
  }).listen(env.WORKER_HEALTH_PORT, '127.0.0.1') : null;

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    healthServer?.close();
    logger.info('Stopping background workers', { signal });
    await runtime.close();
    await flushMonitoring();
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
