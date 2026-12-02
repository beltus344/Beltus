import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

export const redis = env.REDIS_URL
  ? new Redis(env.REDIS_URL, {
      // Bound API request latency when Redis is down. BullMQ gets its own
      // connection with maxRetriesPerRequest: null in jobs/queue.js.
      maxRetriesPerRequest: 2,
      lazyConnect: true,
      enableReadyCheck: true,
      connectionName: 'beltuz-crm-api',
    })
  : null;

redis?.on('error', (error) => logger.warn('Redis connection error', { code: error.code || 'UNKNOWN' }));
redis?.on('ready', () => logger.info('Redis connection ready'));
redis?.on('reconnecting', () => logger.warn('Redis reconnecting'));
redis?.on('end', () => logger.warn('Redis connection ended'));
