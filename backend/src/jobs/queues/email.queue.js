import { z } from 'zod';
import { enqueueJob, getQueue, QUEUE_NAMES } from './registry.js';
import { idempotentJobOptions } from './job-options.js';

const common = z.object({
  to: z.string().email().max(254),
  firstName: z.string().trim().max(80).optional().default(''),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export const emailJobSchema = z.discriminatedUnion('template', [
  z.object({ template: z.literal('client-quote'), quoteId: z.string().regex(/^[a-f0-9]{24}$/), attempt: z.number().int().positive(), idempotencyKey: z.string().max(120) }),
  z.object({ template: z.enum(['client-invitation', 'employee-invitation']), userId: z.string().regex(/^[a-f0-9]{24}$/), attempt: z.number().int().positive(), idempotencyKey: z.string().max(120) }),
  z.object({ template: z.literal('payroll-payslip'), payrollId: z.string().regex(/^[a-f0-9]{64}$/), attempt: z.number().int().positive(), idempotencyKey: z.string().max(120) }),
  common.extend({ template: z.literal('welcome'), organizationName: z.string().trim().max(120).optional() }),
  common.extend({ template: z.literal('employee-onboarding'), organizationName: z.string().trim().max(120).optional() }),
  z.object({ template: z.literal('employee-account-created'), userId: z.string().regex(/^[a-f\d]{24}$/i), idempotencyKey: z.string().trim().min(1).max(120) }),
  z.object({ template: z.literal('employee-offer-letter'), userId: z.string().regex(/^[a-f\d]{24}$/i), attempt: z.number().int().positive().optional(), idempotencyKey: z.string().trim().min(1).max(120) }),
  z.object({ template: z.literal('password-reset'), userId: z.string().regex(/^[a-f\d]{24}$/i), idempotencyKey: z.string().trim().min(1).max(120).optional() }),
  common.extend({ template: z.enum(['task-assignment', 'project-update', 'invoice-notification', 'leave-decision']), subject: z.string().trim().min(1).max(160), text: z.string().trim().min(1).max(5000) }),
]);

export async function enqueueEmail(input) {
  const data = emailJobSchema.parse(input);
  return enqueueJob(QUEUE_NAMES.email, data.template, data, idempotentJobOptions('email', data.idempotencyKey));
}

export async function emailWorkerOnline() {
  try {
    return (await getQueue(QUEUE_NAMES.email).getWorkersCount()) > 0;
  } catch {
    return false;
  }
}
