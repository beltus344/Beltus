import { Worker } from 'bullmq';
import { createWorkerConnection } from '../queues/registry.js';
import { logger } from '../../config/logger.js';

export function createManagedWorker(queueName, processor, { concurrency }) {
  const connection = createWorkerConnection(`beltuz-worker-${queueName}`);
  const worker = new Worker(queueName, processor, { connection, concurrency, autorun: true });
  worker.on('failed', (job, error) => logger.error('Background job failed', {
    queue: queueName,
    jobId: job?.id || 'unknown',
    attemptsMade: job?.attemptsMade || 0,
    code: error.code || 'JOB_FAILED',
  }));
  worker.on('stalled', (jobId) => logger.warn('Background job stalled', { queue: queueName, jobId }));
  worker.on('error', (error) => logger.error('Background worker error', { queue: queueName, code: error.code || 'WORKER_ERROR' }));
  return { worker, connection };
}
