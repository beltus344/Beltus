import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

export const QUEUE_NAMES = Object.freeze({
  email: 'email',
  notification: 'notification',
  report: 'report',
  cleanup: 'cleanup',
});

const queues = new Map();
export const MAX_PENDING_JOBS_PER_QUEUE = 10_000;
const defaultJobOptions = Object.freeze({
  attempts: 5,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: { age: 24 * 60 * 60, count: 500 },
  removeOnFail: { age: 7 * 24 * 60 * 60, count: 1000 },
});

function createConnection(connectionName, maxRetriesPerRequest, enableReadyCheck) {
  if (!env.REDIS_URL) throw new Error('Set REDIS_URL before starting background jobs.');
  const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest,
    enableReadyCheck,
    connectionName,
  });
  connection.on('error', (error) => logger.error('BullMQ Redis connection error', { code: error.code || 'UNKNOWN', connectionName }));
  return connection;
}

// Producers should fail requests promptly; workers keep waiting for Redis to recover.
export const createProducerConnection = (name = 'beltuz-crm-producer') => createConnection(name, 2, true);
export const createWorkerConnection = (name = 'beltuz-crm-worker') => createConnection(name, null, false);

export function getQueue(name) {
  if (!Object.values(QUEUE_NAMES).includes(name)) throw new Error(`Unknown queue: ${name}`);
  if (!queues.has(name)) {
    const connection = createProducerConnection(`beltuz-queue-${name}`);
    const queue = new Queue(name, { connection, defaultJobOptions });
    queue.on('error', (error) => logger.error('Queue error', { queue: name, code: error.code || 'UNKNOWN' }));
    queues.set(name, { queue, connection });
  }
  return queues.get(name).queue;
}

export function assertQueueCapacity(counts) {
  if ((counts.waiting || 0) + (counts.delayed || 0) >= MAX_PENDING_JOBS_PER_QUEUE) {
    const error = new Error('Queue has reached its pending job limit.');
    error.code = 'QUEUE_BACKPRESSURE';
    throw error;
  }
}

export async function enqueueJob(queueName, jobName, data, options = {}) {
  const queue = getQueue(queueName);
  if (options.jobId) {
    const existing = await queue.getJob(options.jobId);
    if (existing) return existing;
  }
  const counts = await queue.getJobCounts('waiting', 'delayed');
  assertQueueCapacity(counts);
  return queue.add(jobName, data, options);
}

export async function getQueueHealth() {
  const result = {};
  for (const name of Object.values(QUEUE_NAMES)) {
    const queue = getQueue(name);
    try {
      result[name] = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed');
    } catch {
      result[name] = { status: 'unavailable' };
    }
  }
  return result;
}

export async function closeQueues() {
  await Promise.allSettled([...queues.values()].map(async ({ queue, connection }) => {
    await queue.close();
    await connection.quit();
  }));
  queues.clear();
}

export { defaultJobOptions };
