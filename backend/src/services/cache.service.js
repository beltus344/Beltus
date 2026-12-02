import { createHash } from 'node:crypto';
import { redis } from '../config/redis.js';
import { logger } from '../config/logger.js';

export const CACHE_TTL = Object.freeze({
  dashboardOverview: 60,
  employeeCount: 90,
  projectSummary: 60,
  leadStatistics: 60,
  crmConfiguration: 300,
  departmentSummary: 120,
});

const PREFIX = 'beltuz:cache:v1:';

const digest = (value) => createHash('sha256').update(String(value)).digest('hex');

function logCacheError(action, error) {
  logger.warn('Cache operation failed; continuing without cache', {
    action,
    code: error?.code || 'CACHE_ERROR',
  });
}

export function createCacheService(client = redis) {
  async function get(key) {
    if (!client) return undefined;
    try {
      const value = await client.get(`${PREFIX}${key}`);
      if (value === null) return undefined;
      try { return JSON.parse(value); } catch { return undefined; }
    } catch (error) {
      logCacheError('get', error);
      return undefined;
    }
  }

  async function set(key, value, ttlSeconds) {
    if (!client || !Number.isInteger(ttlSeconds) || ttlSeconds <= 0) return false;
    try {
      await client.set(`${PREFIX}${key}`, JSON.stringify(value), 'EX', ttlSeconds);
      return true;
    } catch (error) {
      logCacheError('set', error);
      return false;
    }
  }

  async function del(key) {
    if (!client) return false;
    try {
      await client.del(`${PREFIX}${key}`);
      return true;
    } catch (error) {
      logCacheError('delete', error);
      return false;
    }
  }

  async function invalidate(pattern) {
    if (!client) return 0;
    let cursor = '0';
    let removed = 0;
    try {
      do {
        const [nextCursor, keys] = await client.scan(cursor, 'MATCH', `${PREFIX}${pattern}`, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length) removed += await client.unlink(...keys);
      } while (cursor !== '0');
      return removed;
    } catch (error) {
      logCacheError('invalidate', error);
      return 0;
    }
  }

  async function invalidateTenant(resource, tenantId) {
    if (!/^[a-z\d_-]+$/i.test(resource || '') || !tenantId) return 0;
    return invalidate(`${resource}:${digest(tenantId)}:*`);
  }

  async function remember(key, ttlSeconds, loader) {
    const cached = await get(key);
    if (cached !== undefined) return cached;
    // MongoDB remains authoritative: loader errors are allowed to reach the caller.
    const value = await loader();
    await set(key, value, ttlSeconds);
    return value;
  }

  return { get, set, del, invalidate, invalidateTenant, remember };
}

export const cache = createCacheService();

// Hash key context so Redis keys are bounded and do not contain raw user input.
export function makeScopedCacheKey(resource, { tenantId, userId, permissionScope = 'default', variant = 'all' }) {
  if (!/^[a-z\d_-]+$/i.test(resource || '') || !tenantId || !userId) {
    throw new Error('Cache keys require a simple resource name, tenantId, and userId.');
  }
  const userScope = digest(JSON.stringify([String(userId), String(permissionScope), String(variant)]));
  return `${resource}:${digest(tenantId)}:${userScope}`;
}

export function invalidateCacheResource(resource) {
  return cache.invalidate(`${resource}:*`);
}

export function invalidateTenantCacheResource(resource, tenantId) {
  return cache.invalidateTenant(resource, tenantId);
}
