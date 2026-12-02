import { Router } from 'express';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { getQueueHealth } from '../jobs/queues/registry.js';

const router = Router();

router.get('/queues', authenticate, requirePermission('jobs.monitor'), async (_request, response, next) => {
  try {
    response.json({ ok: true, data: { queues: await getQueueHealth() } });
  } catch (error) {
    next(error);
  }
});

export default router;
