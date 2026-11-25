import { describe, expect, it, vi } from 'vitest';
import { DomainException } from '@/core/errors/domain.error.js';
import type { NotificationDelivery } from '@/core/notifications/notification-sender.js';
import { UnsupportedHandleException } from '@/modules/notifications/data/notification-errors.js';
import { WebPushNotificationSender } from '@/modules/notifications/data/web-push-notification-sender.js';
import { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
import { TargetHandleAdapter } from '@/modules/notifications/logic/target-handle.adapter.js';

const input = {
  endpoint: 'https://push.example.com/endpoint-1234',
  p256dh: 'cDI1NmRoLXZhbHVl',
  auth: 'YXV0aC12YWx1ZQ',
} as const;

const subscription = {
  endpoint: input.endpoint,
  keys: { p256dh: input.p256dh, auth: input.auth },
} as const;

const delivery: NotificationDelivery = {
  deliveryId: 'aabbccdd-aabb-ccdd-eeff-001122334455',
  targetId: 'target-1',
  platform: 'web',
  handleHash: 'a'.repeat(64),
  handle: new WebPushSubscriptionCodec().encodeSubscription(input),
  type: 'mention_created',
  chatId: 'chat-1',
  messageId: 'message-1',
  senderId: 'sender-1',
  mentionedUserId: 'user-1',
  occurredAt: '2026-11-24T10:00:00.000Z',
};

function setup() {
  const client = {
    sendNotification: vi.fn(
      async (_subscription: unknown, _payload: string, _options: Record<string, unknown>) =>
        undefined,
    ),
    statusCodeOf: vi.fn((_error: unknown): number | undefined => undefined),
  };
  const codec = new WebPushSubscriptionCodec();
  const adapter = new TargetHandleAdapter(codec);
  const logger = { warn: vi.fn() };
  const sender = new WebPushNotificationSender(client as never, adapter, logger as never);

  return { sender, client, codec, adapter, logger };
}

describe('WebPushNotificationSender', () => {
  it('sends an IDs-only payload through the injected client', async () => {
    const { sender, client } = setup();

    await sender.send(delivery);

    expect(client.sendNotification).toHaveBeenCalledTimes(1);
    const [sentSubscription, rawPayload, options] = client.sendNotification.mock.calls[0] ?? [];

    expect(sentSubscription).toEqual(subscription);
    expect(JSON.parse(rawPayload as string)).toEqual({
      type: 'mention_created',
      chatId: 'chat-1',
      messageId: 'message-1',
      senderId: 'sender-1',
      mentionedUserId: 'user-1',
      occurredAt: '2026-11-24T10:00:00.000Z',
    });
    expect(options).toMatchObject({ TTL: 86_400, topic: 'aabbccddaabbccddeeff001122334455' });
    expect(rawPayload).not.toContain('message body');
  });

  it('normalizes provider errors without logging secrets', async () => {
    const { sender, client, logger } = setup();
    client.sendNotification.mockRejectedValueOnce(new Error('gone'));
    client.statusCodeOf.mockReturnValueOnce(410);

    await expect(sender.send(delivery)).rejects.toBeInstanceOf(DomainException);

    const logged = JSON.stringify(logger.warn.mock.calls[0] ?? []);
    expect(logged).toContain('410');
    expect(logged).not.toContain(subscription.endpoint);
    expect(logged).not.toContain(subscription.keys.p256dh);
    expect(logged).not.toContain(subscription.keys.auth);
  });

  it('rejects a legacy non-web handle without decoding it as a Web Push subscription', async () => {
    const { sender, client, codec } = setup();
    const decode = vi.spyOn(codec, 'decode');

    await expect(
      sender.send({ ...delivery, platform: 'ios', handle: 'legacy-ios-token' }),
    ).rejects.toBeInstanceOf(UnsupportedHandleException);

    expect(decode).not.toHaveBeenCalled();
    expect(client.sendNotification).not.toHaveBeenCalled();
  });
});
