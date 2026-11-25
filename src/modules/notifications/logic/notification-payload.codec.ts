import { injectable } from 'inversify';
import { ZodError, z } from 'zod';
import type { NotificationDelivery } from '@/core/notifications/notification-sender.js';
import { StoredPayloadInvalidException } from '@/modules/notifications/data/notification-errors.js';
import type { NotificationOutboxRecord } from '@/modules/notifications/logic/entities/notification-outbox-record.js';

const identifiers = {
  chatId: z.string().min(1),
  messageId: z.string().min(1),
  senderId: z.string().min(1),
  occurredAt: z.string().min(1),
} as const;

/** The only payload stored in the outbox and sent over the wire: identifiers, never content. */
export const notificationPayloadSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message_created'), ...identifiers }).strict(),
  z.object({ type: z.literal('message_reply'), ...identifiers }).strict(),
  z
    .object({
      type: z.literal('mention_created'),
      ...identifiers,
      mentionedUserId: z.string().min(1),
    })
    .strict(),
]);

export type NotificationPayload = z.infer<typeof notificationPayloadSchema>;

export type NotificationPayloadDelivery = Omit<
  NotificationDelivery,
  'handle' | 'handleHash' | 'platform'
>;

type NotificationPayloadEvent =
  | ({ type: 'message_created' | 'message_reply' } & {
      chatId: string;
      messageId: string;
      senderId: string;
      occurredAt: string;
    })
  | {
      type: 'mention_created';
      chatId: string;
      messageId: string;
      senderId: string;
      occurredAt: string;
      mentionedUserId?: string;
      mentionedUserIds?: readonly string[];
    };

/** Translates validated events and stored records into one strict IDs-only payload shape. */
@injectable()
export class NotificationPayloadCodec {
  toOutboxPayload(event: NotificationPayloadEvent, mentionedUserId?: string): NotificationPayload {
    return notificationPayloadSchema.parse({
      type: event.type,
      chatId: event.chatId,
      messageId: event.messageId,
      senderId: event.senderId,
      occurredAt: event.occurredAt,
      ...(event.type === 'mention_created'
        ? {
            mentionedUserId:
              mentionedUserId ?? event.mentionedUserId ?? event.mentionedUserIds?.[0] ?? '',
          }
        : {}),
    });
  }

  toDelivery(record: NotificationOutboxRecord): NotificationPayloadDelivery {
    let payload: NotificationPayload;

    try {
      payload = notificationPayloadSchema.parse({ ...record.payload, type: record.type });
    } catch (cause) {
      const fields =
        cause instanceof ZodError
          ? cause.issues.map((issue) => issue.path.join('.')).join(', ')
          : 'payload';

      throw new StoredPayloadInvalidException(fields, cause);
    }

    return {
      deliveryId: record.id,
      targetId: record.targetId,
      type: payload.type,
      chatId: payload.chatId,
      messageId: payload.messageId,
      senderId: payload.senderId,
      mentionedUserId: payload.type === 'mention_created' ? payload.mentionedUserId : null,
      occurredAt: payload.occurredAt,
    };
  }
}
