import { afterEach, describe, expect, it, vi } from 'vitest';
import * as webpush from 'web-push';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import { PostgresNotificationOutboxRepository } from '@/modules/notifications/data/postgres-notification-outbox.repository.js';
import { PostgresNotificationTargetRepository } from '@/modules/notifications/data/postgres-notification-target.repository.js';
import { WebPushClient } from '@/modules/notifications/data/web-push.client.js';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from '../messages/messaging-api.fixture.js';

const ENV_NAMES = [
  'NOTIFICATION_PROVIDER',
  'NOTIFICATION_VAPID_SUBJECT',
  'NOTIFICATION_VAPID_PUBLIC_KEY',
  'NOTIFICATION_VAPID_PRIVATE_KEY',
] as const;

class LegacyHandleFixture {
  private readonly original = new Map(ENV_NAMES.map((name) => [name, process.env[name]]));

  setEnv(keys: { publicKey: string; privateKey: string }): void {
    process.env.NOTIFICATION_PROVIDER = 'webpush';
    process.env.NOTIFICATION_VAPID_SUBJECT = 'mailto:ops@example.test';
    process.env.NOTIFICATION_VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.NOTIFICATION_VAPID_PRIVATE_KEY = keys.privateKey;
  }

  restoreEnv(): void {
    for (const name of ENV_NAMES) {
      const value = this.original.get(name);
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }

  async seedTarget(app: TestApp, userId: string): Promise<string> {
    const config = app.container.get<AppConfig>(CORE_TYPES.Config);
    const key = config.notifications.encryptionKey;

    if (!key) {
      throw new Error('notification target encryption key was not configured');
    }

    const sealed = new NotificationTargetCipher(key).encrypt('legacy-ios-token');
    const target = await new PostgresNotificationTargetRepository(app.db).createWithinLimit(
      userId,
      10,
      {
        userId,
        platform: 'ios',
        handleCiphertext: sealed.ciphertext,
        handleIv: sealed.iv,
        handleAuthTag: sealed.authTag,
        handleHash: sealed.hash,
        handleHint: sealed.hint,
        label: null,
      },
    );

    if (!target) {
      throw new Error('legacy target was not seeded');
    }

    expect(target.platform).toBe('ios');

    return target.id;
  }

  async seedOutbox(app: TestApp, userId: string, targetId: string): Promise<string> {
    const outbox = new PostgresNotificationOutboxRepository(app.db);
    const eventId = await outbox.nextEventId();
    const [seeded] = await outbox.createMany([
      {
        eventId,
        targetId,
        userId,
        type: 'message_created',
        payload: {
          chatId: eventId,
          messageId: eventId,
          senderId: userId,
          occurredAt: new Date().toISOString(),
        },
      },
    ]);

    if (!seeded) {
      throw new Error('outbox row was not seeded');
    }

    return seeded.id;
  }

  async waitForStatus(app: TestApp, outboxId: string): Promise<string> {
    const repository = new PostgresNotificationOutboxRepository(app.db);
    let status = '';

    for (let attempt = 0; attempt < 40; attempt += 1) {
      status = (await repository.findById(outboxId))?.status ?? '';
      if (status === 'sent') {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    return status;
  }
}

describe('legacy notification handles under webpush', () => {
  let app: TestApp | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.restoreAllMocks();
  });

  it('marks a legacy non-web outbox row sent without calling the provider', async () => {
    const fixture = new LegacyHandleFixture();
    fixture.setEnv(webpush.generateVAPIDKeys());
    const send = vi.spyOn(WebPushClient.prototype, 'sendNotification').mockResolvedValue(undefined);

    try {
      app = await TestApp.create();
      await app.clearDatabase();
      const user = await new MessagingApiFixture(app).verifiedUser('LegacyHandleUser');
      const targetId = await fixture.seedTarget(app, user.id);
      const outboxId = await fixture.seedOutbox(app, user.id, targetId);

      await app.close();
      app = await TestApp.create();

      expect(await fixture.waitForStatus(app, outboxId)).toBe('sent');
      expect(send).not.toHaveBeenCalled();
    } finally {
      fixture.restoreEnv();
    }
  });
});
