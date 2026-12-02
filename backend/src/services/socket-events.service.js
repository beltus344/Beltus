import { z } from 'zod';

export const SOCKET_EVENT_CHANNEL = 'beltuz:socket:events:v1';
export const userRoomName = (userId) => `user:${userId}`;

const eventSchema = z.object({
  recipientUserId: z.string().regex(/^[a-f\d]{24}$/i),
  event: z.enum(['task:assigned', 'project:updated', 'message:new', 'invoice:updated', 'leave:decision']),
  payload: z.object({
    title: z.string().max(120),
    message: z.string().max(500),
    entityId: z.string().max(100).optional(),
    createdAt: z.string().datetime(),
  }).strict(),
}).strict();

export async function publishUserSocketEvent(client, input) {
  const event = eventSchema.parse(input);
  await client.publish(SOCKET_EVENT_CHANNEL, JSON.stringify(event));
}

export async function subscribeSocketEvents(client, io) {
  await client.subscribe(SOCKET_EVENT_CHANNEL);
  client.on('message', (channel, rawMessage) => {
    if (channel !== SOCKET_EVENT_CHANNEL) return;
    try {
      const event = eventSchema.parse(JSON.parse(rawMessage));
      io.to(userRoomName(event.recipientUserId)).emit(event.event, event.payload);
    } catch {
      // Ignore malformed internal messages; never allow a Redis message to select arbitrary rooms/events.
    }
  });
}
