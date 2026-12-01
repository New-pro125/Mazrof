import { describe, expect, it } from 'vitest';
import { AppConfig } from '@/core/config/app.config.js';
import { EnvironmentReader } from '@/core/config/environment.reader.js';
import { testEnvironmentSource } from '../helpers/config-source.js';

const reader = (overrides: Readonly<Record<string, string>> = {}) =>
  new EnvironmentReader(testEnvironmentSource(overrides));

describe('AppConfig assembly (A4, A10, A11, N5)', () => {
  it('builds from an injected reader without touching process.env', () => {
    const config = AppConfig.from(reader());

    expect(config.databaseUrl).toBe('postgres://user:pass@localhost:5432/messenger');
    expect(config.redisUrl).toBe('redis://localhost:6379');
  });

  it('reads notification settings from named environment records', () => {
    const config = AppConfig.from(
      reader({
        NOTIFICATIONS_ENABLED: 'true',
        NOTIFICATION_PROVIDER: 'webpush',
        NOTIFICATION_TARGET_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64url'),
        NOTIFICATION_VAPID_SUBJECT: 'mailto:ops@example.test',
        NOTIFICATION_VAPID_PUBLIC_KEY: 'public-vapid-key',
        NOTIFICATION_VAPID_PRIVATE_KEY: 'private-vapid-key',
        NOTIFICATION_MAX_TARGETS_PER_USER: '12',
      }),
    );

    expect(config.notifications.enabled).toBe(true);
    expect(config.notifications.provider).toBe('webpush');
    expect(config.notifications.vapidSubject).toBe('mailto:ops@example.test');
    expect(config.notifications.maxTargetsPerUser).toBe(12);
  });

  it('uses the shared CSV parser for origins and content types', () => {
    const config = AppConfig.from(
      reader({
        APP_ORIGINS: 'https://a.test, https://b.test, https://a.test',
        MEDIA_ALLOWED_CONTENT_TYPES: 'image/png, image/jpeg, image/png',
      }),
    );

    expect(config.http.corsOrigins).toEqual(['https://a.test', 'https://b.test']);
    expect(config.media.allowedContentTypes).toEqual(['image/png', 'image/jpeg']);
  });

  it('rejects fractional integer settings before they reach the value objects', () => {
    expect(() => AppConfig.from(reader({ AUTH_MAX_FAILED_ATTEMPTS: '3.5' }))).toThrow(
      /AUTH_MAX_FAILED_ATTEMPTS must be an integer/,
    );
    expect(() => AppConfig.from(reader({ HTTP_BODY_LIMIT_BYTES: '0' }))).toThrow(
      /HTTP_BODY_LIMIT_BYTES must be a positive integer/,
    );
  });

  it('defaults LOG_PRETTY to true only in development and allows env overrides', () => {
    expect(AppConfig.from(reader({ NODE_ENV: 'development' })).logPretty).toBe(true);
    expect(AppConfig.from(reader({ NODE_ENV: 'test' })).logPretty).toBe(false);
    expect(
      AppConfig.from(
        reader({
          NODE_ENV: 'production',
          ACCESS_TOKEN_PRIVATE_KEY: Buffer.alloc(32, 2).toString('base64url'),
        }),
      ).logPretty,
    ).toBe(false);
    expect(AppConfig.from(reader({ NODE_ENV: 'development', LOG_PRETTY: 'false' })).logPretty).toBe(
      false,
    );
    expect(AppConfig.from(reader({ NODE_ENV: 'test', LOG_PRETTY: 'true' })).logPretty).toBe(true);
  });
});
