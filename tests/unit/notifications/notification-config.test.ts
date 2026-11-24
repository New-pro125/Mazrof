import { describe, expect, it } from 'vitest';
import { NotificationConfig } from '@/core/config/app.config.js';

describe('NotificationConfig', () => {
  it('accepts a base64url 32-byte key', () => {
    const config = new NotificationConfig(
      true,
      Buffer.alloc(32, 7).toString('base64url'),
      20,
      5,
      5,
      1000,
    );

    expect(config.encryptionKey).toHaveLength(32);
    expect(config.maxTargetsPerUser).toBe(20);
  });

  it('rejects a short key when enabled and non-positive limits', () => {
    expect(
      () => new NotificationConfig(true, Buffer.alloc(16).toString('base64url'), 20, 5, 5, 1000),
    ).toThrow('NOTIFICATION_TARGET_ENCRYPTION_KEY');
    expect(
      () => new NotificationConfig(true, Buffer.alloc(32).toString('base64url'), 0, 5, 5, 1000),
    ).toThrow('NOTIFICATION_MAX_TARGETS_PER_USER');
  });

  it('allows a missing key when notifications are disabled', () => {
    const config = new NotificationConfig(false, undefined, 20, 5, 5, 1000);

    expect(config.enabled).toBe(false);
    expect(config.encryptionKey).toBeNull();
  });
});
