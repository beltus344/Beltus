import { z } from 'zod';

const schema = z.object({
  kind: z.literal('expired-sessions-and-activity'),
  activityRetentionDays: z.number().int().min(30).max(3650),
});

export function createCleanupProcessor({ deleteExpiredSessions, deleteOldActivity }) {
  return async function processCleanup(job) {
    const { activityRetentionDays } = schema.parse(job.data);
    const cutoff = new Date(Date.now() - activityRetentionDays * 24 * 60 * 60 * 1000);
    const [sessions, activity] = await Promise.all([
      deleteExpiredSessions(new Date()),
      deleteOldActivity(cutoff),
    ]);
    return { expiredSessionsRemoved: sessions.deletedCount || 0, activityLogsRemoved: activity.deletedCount || 0 };
  };
}
