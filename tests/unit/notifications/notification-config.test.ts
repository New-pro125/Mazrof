import { describe, expect, it } from 'vitest';
import { NotificationConfig } from '@/core/config/app.config.js';

const key = Buffer.alloc(32, 7).toString('base64url');
const vapid = {
  subject: 'mailto:admin@example.com',
  publicKey: 'public-vapid-key',
  privateKey: 'private-vapid-key',
};

describe('NotificationConfig', () => {
  it('accepts Web Push configuration with a base64url 32-byte key', () => {
    const config = new NotificationConfig(
      true,
      key,
      'webpush',
      vapid.subject,
      vapid.publicKey,
      vapid.privateKey,
      20,
      5,
      5,
      1000,
      500,
      60000,
    );

    expect(config.encryptionKey).toHaveLength(32);
    expect(config.provider).toBe('webpush');
    expect(config.vapidSubject).toBe('mailto:admin@example.com');
    expect(config.reconcileBatchSize).toBe(500);
    expect(config.relayIntervalMs).toBe(60000);
  });

  it('accepts logging mode without VAPID values', () => {
    const config = new NotificationConfig(
      true,
      key,
      'logging',
      undefined,
      undefined,
      undefined,
      20,
      5,
      5,
      1000,
      500,
      60000,
    );

    expect(config.provider).toBe('logging');
    expect(config.vapidSubject).toBeNull();
    expect(config.vapidPublicKey).toBeNull();
    expect(config.vapidPrivateKey).toBeNull();
  });

  it('rejects missing VAPID values in Web Push mode', () => {
    expect(
      () =>
        new NotificationConfig(
          true,
          key,
          'webpush',
          undefined,
          vapid.publicKey,
          vapid.privateKey,
          20,
          5,
          5,
          1000,
          500,
          60000,
        ),
    ).toThrow('NOTIFICATION_VAPID_SUBJECT');
  });

  it('rejects a subject that is neither mailto: nor https:', () => {
    expect(
      () =>
        new NotificationConfig(
          true,
          key,
          'webpush',
          'http://example.com',
          vapid.publicKey,
          vapid.privateKey,
          20,
          5,
          5,
          1000,
          500,
          60000,
        ),
    ).toThrow('NOTIFICATION_VAPID_SUBJECT');
  });

  it('rejects non-positive relay and batch values', () => {
    expect(
      () =>
        new NotificationConfig(
          true,
          key,
          'logging',
          undefined,
          undefined,
          undefined,
          20,
          5,
          5,
          1000,
          0,
          60000,
        ),
    ).toThrow('NOTIFICATION_RECONCILE_BATCH_SIZE');
    expect(
      () =>
        new NotificationConfig(
          true,
          key,
          'logging',
          undefined,
          undefined,
          undefined,
          20,
          5,
          5,
          1000,
          500,
          0,
        ),
    ).toThrow('NOTIFICATION_RELAY_INTERVAL_MS');
  });

  it('allows a missing key when notifications are disabled', () => {
    const config = new NotificationConfig(
      false,
      undefined,
      'logging',
      undefined,
      undefined,
      undefined,
      20,
      5,
      5,
      1000,
      500,
      60000,
    );

    expect(config.enabled).toBe(false);
    expect(config.encryptionKey).toBeNull();
  });
});
