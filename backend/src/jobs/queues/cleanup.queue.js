import { z } from 'zod';
import { enqueueJob, QUEUE_NAMES } from './registry.js';
import { idempotentJobOptions } from './job-options.js';

const cleanupJobSchema = z.object({
  kind: z.literal('expired-sessions-and-activity'),
  activityRetentionDays: z.number().int().min(30).max(3650).default(365),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export async function enqueueCleanup(input = { kind: 'expired-sessions-and-activity' }) {
  const data = cleanupJobSchema.parse(input);
  return enqueueJob(QUEUE_NAMES.cleanup, data.kind, data, idempotentJobOptions('cleanup', data.idempotencyKey));
}
