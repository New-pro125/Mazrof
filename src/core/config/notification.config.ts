export type NotificationProvider = 'webpush' | 'logging';

export const NOTIFICATION_PROVIDERS: readonly NotificationProvider[] = ['webpush', 'logging'];

/** Named inputs for notification assembly; values come from `EnvironmentReader`. */
export interface NotificationConfigOptions {
  readonly enabled: boolean;
  /** Base64url-encoded 32-byte key; required only when notifications are enabled. */
  readonly targetEncryptionKey?: string | undefined;
  readonly provider: NotificationProvider;
  readonly vapidSubject?: string | undefined;
  readonly vapidPublicKey?: string | undefined;
  readonly vapidPrivateKey?: string | undefined;
  readonly maxTargetsPerUser: number;
  readonly queueConcurrency: number;
  readonly maxAttempts: number;
  readonly backoffMs: number;
  readonly reconcileBatchSize: number;
  readonly relayIntervalMs: number;
}

interface NotificationVapidConfig {
  readonly subject: string | null;
  readonly publicKey: string | null;
  readonly privateKey: string | null;
}

/**
 * Feature-owned notification settings, assembled from one named record.
 *
 * Validation messages intentionally name the environment variables so boot
 * failures remain actionable. Environment reading stays in `EnvironmentReader`.
 */
export class NotificationConfig {
  readonly enabled: boolean;
  readonly encryptionKey: Buffer | null;
  readonly provider: NotificationProvider;
  readonly vapidSubject: string | null;
  readonly vapidPublicKey: string | null;
  readonly vapidPrivateKey: string | null;
  readonly maxTargetsPerUser: number;
  readonly queueConcurrency: number;
  readonly maxAttempts: number;
  readonly backoffMs: number;
  readonly reconcileBatchSize: number;
  readonly relayIntervalMs: number;

  private constructor(options: NotificationConfigOptions) {
    const {
      enabled,
      targetEncryptionKey,
      provider,
      vapidSubject,
      vapidPublicKey,
      vapidPrivateKey,
      maxTargetsPerUser,
      queueConcurrency,
      maxAttempts,
      backoffMs,
      reconcileBatchSize,
      relayIntervalMs,
    } = options;

    if (!NOTIFICATION_PROVIDERS.includes(provider)) {
      throw new Error('NOTIFICATION_PROVIDER must be one of: webpush, logging');
    }

    this.enabled = enabled;
    this.encryptionKey = enabled ? this.readEncryptionKey(targetEncryptionKey) : null;

    const vapid = this.resolveVapid(
      enabled,
      provider,
      vapidSubject,
      vapidPublicKey,
      vapidPrivateKey,
    );

    this.provider = provider;
    this.vapidSubject = vapid.subject;
    this.vapidPublicKey = vapid.publicKey;
    this.vapidPrivateKey = vapid.privateKey;

    this.assertPositive('NOTIFICATION_MAX_TARGETS_PER_USER', maxTargetsPerUser);
    this.assertPositive('NOTIFICATION_QUEUE_CONCURRENCY', queueConcurrency);
    this.assertPositive('NOTIFICATION_MAX_ATTEMPTS', maxAttempts);
    this.assertPositive('NOTIFICATION_BACKOFF_MS', backoffMs);
    this.assertPositive('NOTIFICATION_RECONCILE_BATCH_SIZE', reconcileBatchSize);
    this.assertPositive('NOTIFICATION_RELAY_INTERVAL_MS', relayIntervalMs);

    this.maxTargetsPerUser = maxTargetsPerUser;
    this.queueConcurrency = queueConcurrency;
    this.maxAttempts = maxAttempts;
    this.backoffMs = backoffMs;
    this.reconcileBatchSize = reconcileBatchSize;
    this.relayIntervalMs = relayIntervalMs;
  }

  static from(options: NotificationConfigOptions): NotificationConfig {
    return new NotificationConfig(options);
  }

  private readEncryptionKey(encoded: string | undefined): Buffer {
    this.assertRequired('NOTIFICATION_TARGET_ENCRYPTION_KEY', encoded);

    const key = Buffer.from(encoded, 'base64url');

    if (key.length !== 32) {
      throw new Error('NOTIFICATION_TARGET_ENCRYPTION_KEY must be a base64url 32-byte value');
    }

    return key;
  }

  private resolveVapid(
    enabled: boolean,
    provider: NotificationProvider,
    subject: string | undefined,
    publicKey: string | undefined,
    privateKey: string | undefined,
  ): NotificationVapidConfig {
    if (!enabled || provider === 'logging') {
      return { subject: null, publicKey: null, privateKey: null };
    }

    this.assertRequired('NOTIFICATION_VAPID_SUBJECT', subject);
    this.assertRequired('NOTIFICATION_VAPID_PUBLIC_KEY', publicKey);
    this.assertRequired('NOTIFICATION_VAPID_PRIVATE_KEY', privateKey);

    if (!/^(mailto:.+|https:\/\/.+)$/.test(subject)) {
      throw new Error('NOTIFICATION_VAPID_SUBJECT must be a mailto: or https: URL');
    }
    if (!/^[A-Za-z0-9_-]+$/.test(publicKey)) {
      throw new Error('NOTIFICATION_VAPID_PUBLIC_KEY must be a base64url value');
    }
    if (!/^[A-Za-z0-9_-]+$/.test(privateKey)) {
      throw new Error('NOTIFICATION_VAPID_PRIVATE_KEY must be a base64url value');
    }

    return { subject, publicKey, privateKey };
  }

  private assertRequired(name: string, value: string | undefined): asserts value is string {
    if (value === undefined) {
      throw new Error(`Missing required environment variable: ${name}`);
    }
  }

  private assertPositive(name: string, value: number): void {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`${name} must be a positive integer`);
    }
  }
}
