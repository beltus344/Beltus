import { z } from 'zod';
import { enqueueJob, QUEUE_NAMES } from './registry.js';
import { idempotentJobOptions } from './job-options.js';

const reportJobSchema = z.object({
  kind: z.literal('active-user-count'),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export async function enqueueReport(input) {
  const data = reportJobSchema.parse(input);
  return enqueueJob(QUEUE_NAMES.report, data.kind, data, idempotentJobOptions('report', data.idempotencyKey));
}
