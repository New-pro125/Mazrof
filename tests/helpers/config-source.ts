import type { EnvironmentSource } from '@/core/config/environment.reader.js';

/** Minimal environment for constructing `AppConfig` in unit tests. */
export const testEnvironmentSource = (
  overrides: Readonly<Record<string, string>> = {},
): EnvironmentSource => ({
  DATABASE_URL: 'postgres://user:pass@localhost:5432/messenger',
  REDIS_URL: 'redis://localhost:6379',
  MEDIA_BUCKET: 'test-bucket',
  MEDIA_ACCESS_KEY_ID: 'test-key',
  MEDIA_SECRET_ACCESS_KEY: 'test-secret',
  MFA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64url'),
  NOTIFICATIONS_ENABLED: 'false',
  ...overrides,
});
