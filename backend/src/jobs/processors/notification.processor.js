import { notificationJobSchema } from '../queues/notification.queue.js';

export function createNotificationProcessor({ emitToUser }) {
  if (typeof emitToUser !== 'function') throw new TypeError('emitToUser is required.');
  return async function processNotification(job) {
    const data = notificationJobSchema.parse(job.data);
    await emitToUser(data.recipientUserId, data.event, {
      title: data.title,
      message: data.message,
      ...(data.entityId ? { entityId: data.entityId } : {}),
      createdAt: new Date().toISOString(),
    });
    return { delivered: true };
  };
}
