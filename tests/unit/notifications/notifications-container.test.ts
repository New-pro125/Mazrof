import { Container } from 'inversify';
import { describe, expect, it, vi } from 'vitest';
import * as webpush from 'web-push';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { LoggingNotificationSender } from '@/modules/notifications/data/logging-notification-sender.js';
import { WebPushClient } from '@/modules/notifications/data/web-push.client.js';
import { WebPushNotificationSender } from '@/modules/notifications/data/web-push-notification-sender.js';
import { NotificationsContainer } from '@/modules/notifications/notifications.container.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

function containerFor(provider: 'webpush' | 'logging'): NotificationsContainer {
  const vapid = webpush.generateVAPIDKeys();
  const config = {
    notifications: {
      provider,
      vapidSubject: 'mailto:ops@example.test',
      vapidPublicKey: vapid.publicKey,
      vapidPrivateKey: vapid.privateKey,
    },
  } as unknown as AppConfig;
  const root = new Container();
  root.bind<AppConfig>(CORE_TYPES.Config).toConstantValue(config);
  root
    .bind(CORE_TYPES.Logger)
    .toConstantValue({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() });
  const reader = { listActiveUserIds: vi.fn(async () => []) };
  root.bind(CORE_TYPES.NotificationRecipientReader).toConstantValue(reader);
  root
    .bind(CORE_TYPES.NotificationMuteReader)
    .toConstantValue({ isMuted: vi.fn(async () => false) });
  root.bind(CORE_TYPES.Db).toConstantValue({});
  root.bind(CORE_TYPES.RedisClient).toConstantValue({});

  return new NotificationsContainer(root);
}

describe('notification provider selection (N3, N10)', () => {
  it('binds WebPushNotificationSender only for the webpush provider', () => {
    const webpushContainer = containerFor('webpush');

    expect(webpushContainer.get(CORE_TYPES.NotificationSender)).toBeInstanceOf(
      WebPushNotificationSender,
    );
    expect(webpushContainer.get(NOTIFICATION_TYPES.WebPushClient)).toBeInstanceOf(WebPushClient);
  });

  it('binds LoggingNotificationSender for the logging provider', () => {
    expect(containerFor('logging').get(CORE_TYPES.NotificationSender)).toBeInstanceOf(
      LoggingNotificationSender,
    );
  });
});
