import { z } from 'zod';

const eventId = z.uuid({ version: 'v7' });

const ids = {
  chatId: eventId,
  messageId: eventId,
  senderId: eventId,
} as const;

export const notificationEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message_created'), ...ids, occurredAt: z.iso.datetime() }).strict(),
  z
    .object({
      type: z.literal('message_reply'),
      ...ids,
      replyToMessageId: eventId,
      occurredAt: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      type: z.literal('mention_created'),
      ...ids,
      mentionedUserIds: z.array(eventId).min(1),
      occurredAt: z.iso.datetime(),
    })
    .strict(),
]);

export type NotificationEvent = z.infer<typeof notificationEventSchema>;
export type NotificationEventType = NotificationEvent['type'];
