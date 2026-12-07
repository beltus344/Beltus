import { Worker } from 'bullmq';
import { createWorkerConnection } from '../queues/registry.js';
import { logger } from '../../config/logger.js';
import { captureOperationalError, workerSpan } from '../../config/sentry.js';

export function createManagedWorker(queueName, processor, { concurrency }) {
  const connection = createWorkerConnection(`beltuz-worker-${queueName}`);
  const worker = new Worker(queueName, workerSpan(queueName, processor), { connection, concurrency, autorun: true });
  worker.on('failed', (job, error) => {
    logger.error('Background job failed', {
      queue: queueName,
      jobId: job?.id || 'unknown',
      attemptsMade: job?.attemptsMade || 0,
      code: error.code || 'JOB_FAILED',
    });
    if (!job || job.finishedOn || job.attemptsMade >= (job.opts.attempts || 1) || error.name === 'UnrecoverableError') {
      captureOperationalError(error, { source: 'bullmq-job', queue: queueName });
    }
  });
  worker.on('stalled', (jobId) => logger.warn('Background job stalled', { queue: queueName, jobId }));
  worker.on('error', (error) => {
    logger.error('Background worker error', { queue: queueName, code: error.code || 'WORKER_ERROR' });
    captureOperationalError(error, { source: 'bullmq-worker', queue: queueName, throttleKey: 'bullmq-infrastructure' });
  });
  return { worker, connection };
}
