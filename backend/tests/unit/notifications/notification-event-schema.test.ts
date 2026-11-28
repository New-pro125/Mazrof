import { describe, expect, it } from 'vitest';
import { notificationEventSchema } from '@/core/notifications/notification-event.js';

const at = '2026-11-24T10:00:00.000Z';

const ids = {
  chatId: '019a0000-0000-7000-8000-000000000001',
  messageId: '019a0000-0000-7000-8000-000000000002',
  senderId: '019a0000-0000-7000-8000-000000000003',
} as const;

describe('notificationEventSchema', () => {
  it('accepts each event type', () => {
    expect(
      notificationEventSchema.parse({ type: 'message_created', ...ids, occurredAt: at }),
    ).toMatchObject({ type: 'message_created' });
    expect(
      notificationEventSchema.parse({
        type: 'message_reply',
        ...ids,
        replyToMessageId: '019a0000-0000-7000-8000-000000000004',
        occurredAt: at,
      }),
    ).toMatchObject({ type: 'message_reply' });
    expect(
      notificationEventSchema.parse({
        type: 'mention_created',
        ...ids,
        mentionedUserIds: ['019a0000-0000-7000-8000-000000000005'],
        occurredAt: at,
      }),
    ).toMatchObject({ type: 'mention_created' });
  });

  it('rejects unknown keys and empty mention arrays', () => {
    expect(() =>
      notificationEventSchema.parse({ type: 'message_created', ...ids, occurredAt: at, body: 'x' }),
    ).toThrow();
    expect(() =>
      notificationEventSchema.parse({
        type: 'mention_created',
        ...ids,
        mentionedUserIds: [],
        occurredAt: at,
      }),
    ).toThrow();
  });

  it('rejects event IDs that are not UUIDv7', () => {
    expect(() =>
      notificationEventSchema.parse({
        type: 'message_created',
        ...ids,
        chatId: '019a0000-0000-4000-8000-000000000001',
        occurredAt: at,
      }),
    ).toThrow();
    expect(() =>
      notificationEventSchema.parse({
        type: 'message_reply',
        ...ids,
        replyToMessageId: '019a0000-0000-4000-8000-000000000004',
        occurredAt: at,
      }),
    ).toThrow();
    expect(() =>
      notificationEventSchema.parse({
        type: 'mention_created',
        ...ids,
        mentionedUserIds: ['019a0000-0000-4000-8000-000000000005'],
        occurredAt: at,
      }),
    ).toThrow();
  });
});
