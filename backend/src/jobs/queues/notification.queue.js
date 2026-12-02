import { z } from 'zod';
import { enqueueJob, QUEUE_NAMES } from './registry.js';
import { idempotentJobOptions } from './job-options.js';

export const notificationJobSchema = z.object({
  recipientUserId: z.string().regex(/^[a-f\d]{24}$/i),
  event: z.enum(['task:assigned', 'project:updated', 'message:new', 'invoice:updated', 'leave:decision']),
  entityId: z.string().max(100).optional(),
  title: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(500),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export async function enqueueNotification(input) {
  const data = notificationJobSchema.parse(input);
  return enqueueJob(QUEUE_NAMES.notification, data.event, data, idempotentJobOptions('notification', data.idempotencyKey));
}
