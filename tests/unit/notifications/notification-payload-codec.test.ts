import { describe, expect, it } from 'vitest';
import { NotificationPayloadCodec } from '@/modules/notifications/logic/notification-payload.codec.js';

const ids = {
  chatId: 'chat-1',
  messageId: 'message-1',
  senderId: 'user-1',
  occurredAt: '2026-11-25T00:00:00.000Z',
} as const;

describe('NotificationPayloadCodec (N2)', () => {
  const codec = new NotificationPayloadCodec();

  it('round-trips an IDs-only mention event into a delivery', () => {
    const event = { type: 'mention_created' as const, ...ids, mentionedUserId: 'user-2' };
    const payload = codec.toOutboxPayload(event);

    expect(payload).toEqual(event);
    expect(
      codec.toDelivery({
        id: 'outbox-1',
        targetId: 'target-1',
        type: event.type,
        payload,
      } as never),
    ).toMatchObject({
      deliveryId: 'outbox-1',
      targetId: 'target-1',
      type: 'mention_created',
      messageId: 'message-1',
      mentionedUserId: 'user-2',
    });
  });

  it('drops reply metadata and keeps message_reply as an outbox type', () => {
    const payload = codec.toOutboxPayload({
      type: 'message_reply',
      ...ids,
      replyToMessageId: 'parent-1',
    } as never);

    expect(payload).not.toHaveProperty('replyToMessageId');
    expect(
      codec.toDelivery({ id: 'outbox-2', type: 'message_reply', payload } as never),
    ).toMatchObject({
      type: 'message_reply',
      mentionedUserId: null,
    });
  });

  it('rejects a missing message id instead of producing "undefined"', () => {
    expect(() => codec.toDelivery({ type: 'mention_created', payload: {} } as never)).toThrow(
      /messageId/,
    );
  });

  it('rejects unknown payload fields with strict union parsing', () => {
    expect(() =>
      codec.toDelivery({
        type: 'message_created',
        payload: { ...ids, body: 'secret body' },
      } as never),
    ).toThrow();
  });
});
