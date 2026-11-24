import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import type { NotificationDelivery } from '@/core/notifications/notification-sender.js';

const pushMocks = vi.hoisted(() => {
  class MockWebPushError extends Error {
    readonly statusCode: number;
    readonly endpoint: string;

    constructor(
      message: string,
      statusCode: number,
      _headers: unknown,
      _body: string,
      endpoint: string,
    ) {
      super(message);
      this.statusCode = statusCode;
      this.endpoint = endpoint;
    }
  }

  return {
    setVapidDetails: vi.fn(),
    sendNotification: vi.fn(
      async (_subscription: unknown, _payload: string, _options: Record<string, unknown>) => ({
        statusCode: 201,
        body: '',
        headers: {},
      }),
    ),
    WebPushError: MockWebPushError,
  };
});

type ErrorModule = typeof import('@/core/errors/domain.error.js');
type SenderModule = typeof import('@/modules/notifications/data/web-push-notification-sender.js');
type CodecModule = typeof import('@/modules/notifications/data/web-push-subscription.codec.js');

let DomainException: ErrorModule['DomainException'];
let WebPushNotificationSender: SenderModule['WebPushNotificationSender'];
let WebPushSubscriptionCodec: CodecModule['WebPushSubscriptionCodec'];

const subscription = {
  endpoint: 'https://push.example.com/endpoint-1234',
  keys: { p256dh: 'cDI1NmRoLXZhbHVl', auth: 'YXV0aC12YWx1ZQ' },
} as const;

let delivery: NotificationDelivery;

function senderWith(logger = { warn: vi.fn() }) {
  const config = {
    notifications: {
      provider: 'webpush',
      vapidSubject: 'mailto:admin@example.com',
      vapidPublicKey: 'public-key',
      vapidPrivateKey: 'private-key',
    },
  } as unknown as AppConfig;

  return {
    logger,
    sender: new WebPushNotificationSender(config, new WebPushSubscriptionCodec(), logger as never),
  };
}

describe('WebPushNotificationSender', () => {
  beforeAll(async () => {
    // The suite shares a module registry; re-import after forcing the mock so an
    // earlier integration test cannot leave the real web-push module cached.
    vi.resetModules();
    vi.doMock('web-push', () => pushMocks);

    const [errorModule, senderModule, codecModule] = await Promise.all([
      import('@/core/errors/domain.error.js'),
      import('@/modules/notifications/data/web-push-notification-sender.js'),
      import('@/modules/notifications/data/web-push-subscription.codec.js'),
    ]);

    DomainException = errorModule.DomainException;
    WebPushNotificationSender = senderModule.WebPushNotificationSender;
    WebPushSubscriptionCodec = codecModule.WebPushSubscriptionCodec;
    delivery = {
      deliveryId: 'aabbccdd-aabb-ccdd-eeff-001122334455',
      targetId: 'target-1',
      platform: 'web',
      handleHash: 'a'.repeat(64),
      handle: new WebPushSubscriptionCodec().encode(subscription),
      type: 'mention_created',
      chatId: 'chat-1',
      messageId: 'message-1',
      senderId: 'sender-1',
      mentionedUserId: 'user-1',
      occurredAt: '2026-11-24T10:00:00.000Z',
    };
  });

  afterAll(() => {
    vi.doUnmock('web-push');
    vi.resetModules();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    pushMocks.sendNotification.mockResolvedValue({
      statusCode: 201,
      body: '',
      headers: {},
    });
  });

  it('initializes VAPID once and sends an IDs-only payload', async () => {
    const { sender } = senderWith();

    await sender.send(delivery);

    expect(pushMocks.setVapidDetails).toHaveBeenCalledWith(
      'mailto:admin@example.com',
      'public-key',
      'private-key',
    );
    expect(pushMocks.sendNotification).toHaveBeenCalledTimes(1);

    const [call] = pushMocks.sendNotification.mock.calls;
    if (call === undefined) {
      throw new Error('sendNotification was not called');
    }

    const [sentSubscription, rawPayload, options] = call;

    expect(sentSubscription).toEqual(subscription);
    expect(JSON.parse(rawPayload)).toEqual({
      type: 'mention_created',
      chatId: 'chat-1',
      messageId: 'message-1',
      senderId: 'sender-1',
      mentionedUserId: 'user-1',
      occurredAt: '2026-11-24T10:00:00.000Z',
    });
    expect(options).toMatchObject({ TTL: 86400, topic: 'aabbccddaabbccddeeff001122334455' });
    expect(rawPayload).not.toContain('message body');
    expect(rawPayload).not.toContain('private-key');
  });

  it('normalizes provider errors without logging secrets', async () => {
    const { sender, logger } = senderWith();
    const error = new pushMocks.WebPushError('gone', 410, {}, '', subscription.endpoint);
    pushMocks.sendNotification.mockRejectedValueOnce(error);

    await expect(sender.send(delivery)).rejects.toBeInstanceOf(DomainException);

    const logged = JSON.stringify(logger.warn.mock.calls[0] ?? []);
    expect(logged).toContain('410');
    expect(logged).not.toContain(subscription.endpoint);
    expect(logged).not.toContain(subscription.keys.p256dh);
    expect(logged).not.toContain(subscription.keys.auth);
    expect(logged).not.toContain('private-key');
  });
});
