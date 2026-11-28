import { describe, expect, it } from 'vitest';
import {
  NotificationConfig,
  type NotificationConfigOptions,
} from '@/core/config/notification.config.js';

const key = Buffer.alloc(32, 7).toString('base64url');
const vapid = {
  subject: 'mailto:admin@example.com',
  publicKey: 'public-vapid-key',
  privateKey: 'private-vapid-key',
};

const options = (
  overrides: Partial<NotificationConfigOptions> = {},
): NotificationConfigOptions => ({
  enabled: true,
  targetEncryptionKey: key,
  provider: 'logging',
  vapidSubject: undefined,
  vapidPublicKey: undefined,
  vapidPrivateKey: undefined,
  maxTargetsPerUser: 20,
  queueConcurrency: 5,
  maxAttempts: 5,
  backoffMs: 1000,
  reconcileBatchSize: 500,
  relayIntervalMs: 60_000,
  ...overrides,
});

describe('NotificationConfig', () => {
  it('accepts Web Push configuration with a base64url 32-byte key', () => {
    const config = NotificationConfig.from(
      options({
        provider: 'webpush',
        vapidSubject: vapid.subject,
        vapidPublicKey: vapid.publicKey,
        vapidPrivateKey: vapid.privateKey,
      }),
    );

    expect(config.encryptionKey).toHaveLength(32);
    expect(config.provider).toBe('webpush');
    expect(config.vapidSubject).toBe('mailto:admin@example.com');
    expect(config.reconcileBatchSize).toBe(500);
    expect(config.relayIntervalMs).toBe(60_000);
  });

  it('accepts logging mode without VAPID values', () => {
    const config = NotificationConfig.from(options());

    expect(config.provider).toBe('logging');
    expect(config.vapidSubject).toBeNull();
    expect(config.vapidPublicKey).toBeNull();
    expect(config.vapidPrivateKey).toBeNull();
  });

  it('rejects missing VAPID values in Web Push mode', () => {
    expect(() => NotificationConfig.from(options({ provider: 'webpush' }))).toThrow(
      'NOTIFICATION_VAPID_SUBJECT',
    );
  });

  it('rejects a subject that is neither mailto: nor https:', () => {
    expect(() =>
      NotificationConfig.from(
        options({
          provider: 'webpush',
          vapidSubject: 'http://example.com',
          vapidPublicKey: vapid.publicKey,
          vapidPrivateKey: vapid.privateKey,
        }),
      ),
    ).toThrow('NOTIFICATION_VAPID_SUBJECT');
  });

  it('rejects non-positive relay and batch values', () => {
    expect(() => NotificationConfig.from(options({ reconcileBatchSize: 0 }))).toThrow(
      'NOTIFICATION_RECONCILE_BATCH_SIZE',
    );
    expect(() => NotificationConfig.from(options({ relayIntervalMs: 0 }))).toThrow(
      'NOTIFICATION_RELAY_INTERVAL_MS',
    );
  });

  it('allows a missing key when notifications are disabled', () => {
    const config = NotificationConfig.from(
      options({ enabled: false, targetEncryptionKey: undefined }),
    );

    expect(config.enabled).toBe(false);
    expect(config.encryptionKey).toBeNull();
  });
});
