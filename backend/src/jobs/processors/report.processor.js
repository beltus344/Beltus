import { z } from 'zod';

const schema = z.object({ kind: z.literal('active-user-count') });

export function createReportProcessor({ countActiveUsers }) {
  return async function processReport(job) {
    const { kind } = schema.parse(job.data);
    if (kind === 'active-user-count') return { kind, value: await countActiveUsers() };
    throw new Error('Unsupported report job.');
  };
}
