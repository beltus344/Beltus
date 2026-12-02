import { Router } from 'express';
import { isDatabaseReady } from '../config/database.js';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';

const router = Router();

router.get('/live', (_request, response) => {
  response.json({ ok: true, data: { status: 'alive', service: 'beltuz-crm-api' } });
});

router.get('/ready', async (_request, response) => {
  if (!isDatabaseReady()) {
    return response.status(503).json({ ok: false, error: { code: 'NOT_READY', message: 'A required service is unavailable.' } });
  }
  let cache = redis ? 'unavailable' : 'not-configured';
  if (redis?.status === 'ready') {
    try {
      await redis.ping();
      cache = 'ok';
    } catch {
      cache = 'unavailable';
    }
  }
  response.json({ ok: true, data: { status: 'ready', database: 'ok', redis: cache, environment: env.NODE_ENV } });
});

export default router;
