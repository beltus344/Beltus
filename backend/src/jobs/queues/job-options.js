import { createHash } from 'node:crypto';

export function idempotentJobOptions(prefix, idempotencyKey) {
  if (!idempotencyKey) return {};
  const digest = createHash('sha256').update(String(idempotencyKey)).digest('hex');
  return { jobId: `${prefix}-${digest}` };
}
