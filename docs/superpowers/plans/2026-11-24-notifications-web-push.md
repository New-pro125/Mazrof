# Notifications Web Push Provider and Relay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a real Web Push/VAPID sender behind the existing notification sender port, accept structured web subscriptions, drain and periodically relay pending outbox rows, and close the remaining notification review notes.

**Architecture:** Keep the core `NotificationSender` port and the IDs-only outbox payload unchanged. Encode validated Web Push subscriptions into the existing encrypted target handle, select the provider in the notifications child container, and turn startup reconciliation into a bounded drain plus an overlap-guarded interval timer. No database migration is needed.

**Tech Stack:** Node 24, TypeScript 7, ESM, Express 5, Inversify 8, Drizzle ORM/PostgreSQL, Redis/BullMQ, Zod 4, Vitest/Supertest, `web-push@4.0.0`, `@types/web-push@3.6.4`.

**Spec:** `docs/superpowers/specs/2026-11-24-notifications-web-push-design.md`

## Global Constraints

- Work on the current `main` branch in place; do not create or push a remote branch unless explicitly instructed.
- Run `npm run verify` and `npm run db:check` before reporting completion.
- Use `@/...` aliases and explicit `.js` extensions in relative ESM imports.
- Use classes for behavior; module-level exports are limited to declarative values, symbol tables, and type-only declarations.
- Read environment variables only through `AppConfig`/`EnvironmentReader`.
- Never log the decrypted handle, Web Push endpoint, subscription keys, VAPID private key, message body, preview, or E2EE material.
- Keep `NotificationDelivery` and `CORE_TYPES.NotificationSender` unchanged.
- Keep notification payloads IDs-only; add no body, preview, key, or descriptor.
- Do not add a migration; use the existing `notification_targets` handle columns.
- Do not mount notifications or start the worker/relay when `NOTIFICATIONS_ENABLED=false`.
- Tests must use `NOTIFICATION_PROVIDER=logging`; Web Push sender tests mock `web-push`.

## Review Focus

- **Missing or malformed VAPID config in `webpush` mode:** boot must fail fast with a named config error and must not silently fall back to logging. Pinned in Task 1 by `notification-config.test.ts`.
- **Malformed web subscription from a client:** bad endpoint or keys must return `400 VALIDATION_ERROR` and persist no target. Pinned in Task 2 by `notification-target-api.test.ts`.
- **Duplicate active endpoint:** re-registering the same endpoint while a target is active must return `409 CONFLICT` and leave one active row. Pinned in Task 2/3 by repository and API tests.
- **Reconciliation backlog larger than one batch:** every due `pending` row must be enqueued, and a no-progress batch must stop without spinning. Pinned in Task 5 by `notification-reconciler.test.ts`.
- **Provider/decode failure:** a malformed stored subscription or `web-push` rejection must become a sanitized domain error that the worker retries/dead-letters without logging secrets. Pinned in Task 4 by `web-push-notification-sender.test.ts` and Task 5 by the existing worker test.

---

### Task 1: Provider configuration and dependencies

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src/types/env.d.ts:55-60`
- Modify: `src/core/config/app.config.ts:345-397`
- Modify: `src/core/config/app.config.ts:511-518`
- Modify: `tests/setup.ts:10-12`
- Modify: `tests/unit/notifications/notification-config.test.ts`
- Test: `tests/unit/notifications/notification-config.test.ts`

**Interfaces:**
- Consumes: `EnvironmentReader.readOptional`, `readString`, `readEnum`, `readNumber` from `src/core/config/environment.reader.ts`.
- Produces: `NotificationProvider = 'webpush' | 'logging'`; `NotificationConfig` fields `provider`, `vapidSubject`, `vapidPublicKey`, `vapidPrivateKey`, `reconcileBatchSize`, `relayIntervalMs`; `AppConfig.notifications` supplies these to later tasks.

- [ ] **Step 1: Add the pinned Web Push dependencies**

Run:

```bash
npm install web-push@4.0.0 --save-exact
npm install --save-dev @types/web-push@3.6.4 --save-exact
```

Expected: `package.json` and `package-lock.json` contain `web-push` in `dependencies` and `@types/web-push` in `devDependencies`.

- [ ] **Step 2: Write the failing config test**

Replace `tests/unit/notifications/notification-config.test.ts` with:

```ts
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
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run tests/unit/notifications/notification-config.test.ts`

Expected: FAIL because `NotificationConfig` accepts six arguments, not twelve.

- [ ] **Step 4: Replace `NotificationConfig` and add the provider type**

Replace lines 345–397 of `src/core/config/app.config.ts` with:

```ts
export type NotificationProvider = 'webpush' | 'logging';

const NOTIFICATION_PROVIDERS: readonly NotificationProvider[] = ['webpush', 'logging'];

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

  constructor(
    enabled: boolean,
    encryptionKeyBase64Url: string | undefined,
    provider: NotificationProvider,
    vapidSubject: string | undefined,
    vapidPublicKey: string | undefined,
    vapidPrivateKey: string | undefined,
    maxTargetsPerUser: number,
    queueConcurrency: number,
    maxAttempts: number,
    backoffMs: number,
    reconcileBatchSize: number,
    relayIntervalMs: number,
  ) {
    if (!NOTIFICATION_PROVIDERS.includes(provider)) {
      throw new Error('NOTIFICATION_PROVIDER must be one of: webpush, logging');
    }

    if (!enabled) {
      this.enabled = false;
      this.encryptionKey = null;
      this.vapidSubject = null;
      this.vapidPublicKey = null;
      this.vapidPrivateKey = null;
    } else {
      if (encryptionKeyBase64Url === undefined) {
        throw new Error(
          'Missing required environment variable: NOTIFICATION_TARGET_ENCRYPTION_KEY',
        );
      }

      const key = Buffer.from(encryptionKeyBase64Url, 'base64url');

      if (key.length !== 32) {
        throw new Error('NOTIFICATION_TARGET_ENCRYPTION_KEY must be a base64url 32-byte value');
      }

      if (provider === 'webpush') {
        if (vapidSubject === undefined) {
          throw new Error('Missing required environment variable: NOTIFICATION_VAPID_SUBJECT');
        }
        if (!/^(mailto:.+|https:\/\/.+)$/.test(vapidSubject)) {
          throw new Error('NOTIFICATION_VAPID_SUBJECT must be a mailto: or https: URL');
        }
        if (vapidPublicKey === undefined) {
          throw new Error('Missing required environment variable: NOTIFICATION_VAPID_PUBLIC_KEY');
        }
        if (vapidPrivateKey === undefined) {
          throw new Error('Missing required environment variable: NOTIFICATION_VAPID_PRIVATE_KEY');
        }
        if (!/^[A-Za-z0-9_-]+$/.test(vapidPublicKey)) {
          throw new Error('NOTIFICATION_VAPID_PUBLIC_KEY must be a base64url value');
        }
        if (!/^[A-Za-z0-9_-]+$/.test(vapidPrivateKey)) {
          throw new Error('NOTIFICATION_VAPID_PRIVATE_KEY must be a base64url value');
        }

        this.vapidSubject = vapidSubject;
        this.vapidPublicKey = vapidPublicKey;
        this.vapidPrivateKey = vapidPrivateKey;
      } else {
        this.vapidSubject = null;
        this.vapidPublicKey = null;
        this.vapidPrivateKey = null;
      }

      this.enabled = true;
      this.encryptionKey = key;
    }

    for (const [name, value] of [
      ['NOTIFICATION_MAX_TARGETS_PER_USER', maxTargetsPerUser],
      ['NOTIFICATION_QUEUE_CONCURRENCY', queueConcurrency],
      ['NOTIFICATION_MAX_ATTEMPTS', maxAttempts],
      ['NOTIFICATION_BACKOFF_MS', backoffMs],
      ['NOTIFICATION_RECONCILE_BATCH_SIZE', reconcileBatchSize],
      ['NOTIFICATION_RELAY_INTERVAL_MS', relayIntervalMs],
    ] as const) {
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error(`${name} must be a positive integer`);
      }
    }

    this.provider = provider;
    this.maxTargetsPerUser = maxTargetsPerUser;
    this.queueConcurrency = queueConcurrency;
    this.maxAttempts = maxAttempts;
    this.backoffMs = backoffMs;
    this.reconcileBatchSize = reconcileBatchSize;
    this.relayIntervalMs = relayIntervalMs;
  }
}
```

- [ ] **Step 5: Wire the new values in `AppConfig`**

Replace lines 511–518 of `src/core/config/app.config.ts` with:

```ts
    this.notifications = new NotificationConfig(
      env.readBoolean('NOTIFICATIONS_ENABLED', true),
      env.readOptional('NOTIFICATION_TARGET_ENCRYPTION_KEY'),
      env.readEnum('NOTIFICATION_PROVIDER', NOTIFICATION_PROVIDERS, 'webpush'),
      env.readOptional('NOTIFICATION_VAPID_SUBJECT'),
      env.readOptional('NOTIFICATION_VAPID_PUBLIC_KEY'),
      env.readOptional('NOTIFICATION_VAPID_PRIVATE_KEY'),
      env.readNumber('NOTIFICATION_MAX_TARGETS_PER_USER', 20),
      env.readNumber('NOTIFICATION_QUEUE_CONCURRENCY', 5),
      env.readNumber('NOTIFICATION_MAX_ATTEMPTS', 5),
      env.readNumber('NOTIFICATION_BACKOFF_MS', 1000),
      env.readNumber('NOTIFICATION_RECONCILE_BATCH_SIZE', 500),
      env.readNumber('NOTIFICATION_RELAY_INTERVAL_MS', 60000),
    );
```

- [ ] **Step 6: Add environment declarations**

Replace lines 55–60 in `src/types/env.d.ts` with:

```ts
      NOTIFICATIONS_ENABLED?: string;
      NOTIFICATION_TARGET_ENCRYPTION_KEY?: string;
      NOTIFICATION_PROVIDER?: string;
      NOTIFICATION_VAPID_SUBJECT?: string;
      NOTIFICATION_VAPID_PUBLIC_KEY?: string;
      NOTIFICATION_VAPID_PRIVATE_KEY?: string;
      NOTIFICATION_MAX_TARGETS_PER_USER?: string;
      NOTIFICATION_QUEUE_CONCURRENCY?: string;
      NOTIFICATION_MAX_ATTEMPTS?: string;
      NOTIFICATION_BACKOFF_MS?: string;
      NOTIFICATION_RECONCILE_BATCH_SIZE?: string;
      NOTIFICATION_RELAY_INTERVAL_MS?: string;
```

- [ ] **Step 7: Force the logging provider in tests**

Add this line after line 11 of `tests/setup.ts`:

```ts
process.env.NOTIFICATION_PROVIDER = 'logging';
```

- [ ] **Step 8: Run the focused test and typecheck**

Run:

```bash
npx vitest run tests/unit/notifications/notification-config.test.ts
npm run typecheck
```

Expected: both pass.

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json src/core/config/app.config.ts src/types/env.d.ts tests/setup.ts tests/unit/notifications/notification-config.test.ts
git commit -m "feat(notifications): configure Web Push provider and relay"
```

---

### Task 2: Structured web target, subscription codec, and cipher identity

**Files:**
- Create: `src/modules/notifications/logic/entities/web-push-subscription.ts`
- Create: `src/modules/notifications/data/web-push-subscription.codec.ts`
- Modify: `src/modules/notifications/data/notification-target-cipher.ts`
- Modify: `src/modules/notifications/web/dto/notification.schemas.ts`
- Modify: `src/modules/notifications/logic/notification-target.service.ts`
- Modify: `src/modules/notifications/notifications.types.ts`
- Modify: `src/modules/notifications/notifications.container.ts`
- Create: `tests/unit/notifications/web-push-subscription.codec.test.ts`
- Modify: `tests/unit/notifications/notification-target-cipher.test.ts`
- Modify: `tests/integration/notifications/notification-target-api.test.ts`
- Test: all files above

**Interfaces:**
- Consumes: `NotificationConfig.encryptionKey`, `NotificationConfig.maxTargetsPerUser`, `NotificationTargetRepository.create`.
- Produces: `WebPushSubscription`, `WebPushSubscriptionCodec.encode(subscription): string`, `WebPushSubscriptionCodec.decode(handle): WebPushSubscription`, `NotificationTargetCipher.encrypt(handle, identity?)`, `NOTIFICATION_TYPES.WebPushSubscriptionCodec`, structured `CreateTargetInput`.

- [ ] **Step 1: Write the failing codec and cipher tests**

Create `tests/unit/notifications/web-push-subscription.codec.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DomainException } from '@/core/errors/domain.error.js';
import { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';

const subscription = {
  endpoint: 'https://push.example.com/subscription/1234',
  keys: { p256dh: 'p256dh-value', auth: 'auth-value' },
} as const;

describe('WebPushSubscriptionCodec', () => {
  const codec = new WebPushSubscriptionCodec();

  it('round-trips a subscription and emits a versioned opaque string', () => {
    const encoded = codec.encode(subscription);

    expect(encoded.startsWith('webpush:v1:')).toBe(true);
    expect(encoded).not.toContain(subscription.endpoint);
    expect(codec.decode(encoded)).toEqual(subscription);
  });

  it('rejects an unknown version', () => {
    expect(() => codec.decode('webpush:v2:abc')).toThrow(DomainException);
  });

  it('rejects a malformed payload', () => {
    const malformed = `webpush:v1:${Buffer.from('{}', 'utf8').toString('base64url')}`;

    expect(() => codec.decode(malformed)).toThrow(DomainException);
  });
});
```

Add this test to `tests/unit/notifications/notification-target-cipher.test.ts`:

```ts
  it('uses an explicit identity for the hash and hint when provided', () => {
    const cipher = new NotificationTargetCipher(key);
    const sealed = cipher.encrypt('canonical-subscription-string', 'https://push.example.com/1234');

    expect(sealed.hint).toBe('1234');
    expect(sealed.hash).toBe(
      createHash('sha256').update('https://push.example.com/1234').digest('hex'),
    );
    expect(cipher.decrypt(sealed)).toBe('canonical-subscription-string');
  });
```

Also change its first import to:

```ts
import { createHash, randomBytes } from 'node:crypto';
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/unit/notifications/web-push-subscription.codec.test.ts tests/unit/notifications/notification-target-cipher.test.ts`

Expected: FAIL because the codec file does not exist and `encrypt` takes one argument.

- [ ] **Step 3: Add the subscription entity**

Create `src/modules/notifications/logic/entities/web-push-subscription.ts`:

```ts
export interface WebPushSubscription {
  readonly endpoint: string;
  readonly keys: {
    readonly p256dh: string;
    readonly auth: string;
  };
}
```

- [ ] **Step 4: Add the codec**

Create `src/modules/notifications/data/web-push-subscription.codec.ts`:

```ts
import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import type { WebPushSubscription } from '@/modules/notifications/logic/entities/web-push-subscription.js';

class WebPushSubscriptionCodecException extends DomainException {
  readonly code = ErrorCode.INTERNAL_ERROR;

  constructor(cause: unknown) {
    super('Stored Web Push subscription is invalid', { cause });
  }
}

/** Converts validated web subscriptions to and from an opaque versioned handle. */
export class WebPushSubscriptionCodec {
  encode(subscription: WebPushSubscription): string {
    const canonical = JSON.stringify({
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
    });

    return `webpush:v1:${Buffer.from(canonical, 'utf8').toString('base64url')}`;
  }

  decode(handle: string): WebPushSubscription {
    const parts = handle.split(':');

    if (parts.length !== 3 || parts[0] !== 'webpush' || parts[1] !== 'v1') {
      throw new WebPushSubscriptionCodecException(new Error('Unknown Web Push handle version'));
    }

    try {
      const parsed: unknown = JSON.parse(
        Buffer.from(parts[2] ?? '', 'base64url').toString('utf8'),
      );

      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Web Push payload is not an object');
      }

      const record = parsed as Record<string, unknown>;
      const keys = record['keys'];

      if (
        typeof record['endpoint'] !== 'string' ||
        typeof keys !== 'object' ||
        keys === null
      ) {
        throw new Error('Web Push payload is missing endpoint or keys');
      }

      const keyRecord = keys as Record<string, unknown>;

      if (typeof keyRecord['p256dh'] !== 'string' || typeof keyRecord['auth'] !== 'string') {
        throw new Error('Web Push keys are invalid');
      }

      return {
        endpoint: record['endpoint'],
        keys: { p256dh: keyRecord['p256dh'], auth: keyRecord['auth'] },
      };
    } catch (error) {
      if (error instanceof WebPushSubscriptionCodecException) {
        throw error;
      }
      throw new WebPushSubscriptionCodecException(error);
    }
  }
}
```

- [ ] **Step 5: Extend `NotificationTargetCipher.encrypt`**

In `src/modules/notifications/data/notification-target-cipher.ts`, replace the `encrypt` method with:

```ts
  encrypt(handle: string, identity: string = handle): SealedHandle {
    const iv = this.newIv();
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(handle, 'utf8'), cipher.final()]);

    return {
      ciphertext: ciphertext.toString('base64url'),
      iv: iv.toString('base64url'),
      authTag: cipher.getAuthTag().toString('base64url'),
      hash: createHash('sha256').update(identity).digest('hex'),
      hint: identity.slice(-4),
    };
  }
```

- [ ] **Step 6: Replace the target schemas**

Replace `src/modules/notifications/web/dto/notification.schemas.ts` with:

```ts
import { z } from 'zod';
import type { WebPushSubscription } from '@/modules/notifications/logic/entities/web-push-subscription.js';

export const notificationPlatformSchema = z.enum(['web', 'ios', 'android', 'custom']);

export const webPushSubscriptionSchema = z
  .object({
    endpoint: z
      .url()
      .max(2048)
      .refine((value) => new URL(value).protocol === 'https:', 'endpoint must be an https URL'),
    p256dh: z.base64url().min(1).max(256),
    auth: z.base64url().min(1).max(256),
  })
  .strict() satisfies z.ZodType<WebPushSubscription>;

const webTargetSchema = z
  .object({
    platform: z.literal('web'),
    subscription: webPushSubscriptionSchema,
    label: z.string().min(1).max(120).optional(),
  })
  .strict();

const opaqueTargetSchema = z
  .object({
    platform: z.enum(['ios', 'android', 'custom']),
    handle: z.string().min(1).max(2048),
    label: z.string().min(1).max(120).optional(),
  })
  .strict();

export const createTargetSchema = z.discriminatedUnion('platform', [
  webTargetSchema,
  opaqueTargetSchema,
]);

export const targetParamsSchema = z.object({ targetId: z.uuid() }).strict();

export const targetSchema = z
  .object({
    id: z.uuid(),
    platform: notificationPlatformSchema,
    handleHash: z.string().length(64),
    handleHint: z.string().min(1).max(4),
    label: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'NotificationTarget' });

export type CreateTargetInput = z.infer<typeof createTargetSchema>;
```

- [ ] **Step 7: Update the target service**

Replace `src/modules/notifications/logic/notification-target.service.ts` with:

```ts
import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import type { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import type { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type { WebPushSubscription } from '@/modules/notifications/logic/entities/web-push-subscription.js';
import type { NotificationTargetRepository } from '@/modules/notifications/logic/ports/notification-target.repository.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

class TargetNotFoundException extends DomainException {
  readonly code = ErrorCode.NOTIFICATION_TARGET_NOT_FOUND;

  constructor() {
    super('Notification target not found');
  }
}

class TargetLimitException extends DomainException {
  readonly code = ErrorCode.NOTIFICATION_TARGET_LIMIT_EXCEEDED;

  constructor() {
    super('Notification target limit reached');
  }
}

type CreateTargetInput =
  | {
      platform: 'web';
      subscription: WebPushSubscription;
      label?: string | undefined;
    }
  | {
      platform: 'ios' | 'android' | 'custom';
      handle: string;
      label?: string | undefined;
    };

@injectable()
export class NotificationTargetService {
  constructor(
    @inject(NOTIFICATION_TYPES.NotificationTargetRepository)
    private readonly repository: NotificationTargetRepository,
    @inject(NOTIFICATION_TYPES.NotificationTargetCipher)
    private readonly cipher: NotificationTargetCipher,
    @inject(NOTIFICATION_TYPES.WebPushSubscriptionCodec)
    private readonly codec: WebPushSubscriptionCodec,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async create(userId: string, input: CreateTargetInput): Promise<NotificationTargetRecord> {
    if (
      (await this.repository.countActive(userId)) >= this.config.notifications.maxTargetsPerUser
    ) {
      throw new TargetLimitException();
    }

    const sealed =
      input.platform === 'web'
        ? this.cipher.encrypt(this.codec.encode(input.subscription), input.subscription.endpoint)
        : this.cipher.encrypt(input.handle);

    return this.repository.create({
      userId,
      platform: input.platform,
      handleCiphertext: sealed.ciphertext,
      handleIv: sealed.iv,
      handleAuthTag: sealed.authTag,
      handleHash: sealed.hash,
      handleHint: sealed.hint,
      label: input.label ?? null,
    });
  }

  list(userId: string): Promise<NotificationTargetRecord[]> {
    return this.repository.listActive(userId);
  }

  async revoke(userId: string, id: string): Promise<void> {
    const revoked = await this.repository.revoke(userId, id, new Date());

    if (!revoked) {
      throw new TargetNotFoundException();
    }
  }
}
```

> The `countActive` check above is intentionally retained from the current implementation so the
> existing `409 NOTIFICATION_TARGET_LIMIT_EXCEEDED` API test stays green. Task 3 replaces it with
> the atomic `createWithinLimit` call and keeps `TargetLimitException`. Do not add
> `createWithinLimit` yet — the port is only extended in Task 3.

- [ ] **Step 8: Update container symbols and bindings**

In `src/modules/notifications/notifications.types.ts`, replace the `NotificationSender` line with:

```ts
  WebPushSubscriptionCodec: Symbol.for('Notifications.WebPushSubscriptionCodec'),
```

In `src/modules/notifications/notifications.container.ts`, add these imports:

```ts
import { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
```

Add this binding after the `NotificationTargetCipher` binding:

```ts
    this.bind<WebPushSubscriptionCodec>(NOTIFICATION_TYPES.WebPushSubscriptionCodec)
      .toConstantValue(new WebPushSubscriptionCodec());
```

- [ ] **Step 9: Update the target API test web payloads**

In `tests/integration/notifications/notification-target-api.test.ts`, replace every web target send body of the form:

```ts
{ platform: 'web', handle: '...', label: '...' }
```

with:

```ts
{
  platform: 'web',
  subscription: {
    endpoint: 'https://push.example.com/endpoint',
    p256dh: 'cDI1NmRoLXZhbHVl',
    auth: 'YXV0aC12YWx1ZQ',
  },
  label: 'laptop',
}
```

For the first case, keep the expected `handleHint` assertion but change it to:

```ts
expect(created.body.data.handleHint).toBe('oint');
```

Keep the existing `'rejects malformed handle and platform input'` test unchanged so unknown
platforms remain covered. Add a separate test after it:

```ts
  it('rejects a malformed Web Push subscription', async () => {
    const user = await fixture.verifiedUser('NotifyWebValidation');
    const response = await app.request
      .post('/api/notifications/targets')
      .set(user.headers)
      .send({
        platform: 'web',
        subscription: { endpoint: 'http://push.example.com', p256dh: '', auth: '' },
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
```

Also add a duplicate-endpoint assertion after the first successful web target in the first test:

```ts
    const duplicate = await app.request
      .post('/api/notifications/targets')
      .set(user.headers)
      .send({
        platform: 'web',
        subscription: {
          endpoint: 'https://push.example.com/endpoint',
          p256dh: 'cDI1NmRoLXZhbHVl',
          auth: 'YXV0aC12YWx1ZQ',
        },
      });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');
```

The duplicate insert is rejected by the partial unique index and creates no row, so the existing
list/revoke assertions still hold.

- [ ] **Step 10: Run focused tests and typecheck**

Run:

```bash
npx vitest run tests/unit/notifications/web-push-subscription.codec.test.ts tests/unit/notifications/notification-target-cipher.test.ts tests/integration/notifications/notification-target-api.test.ts
npm run typecheck
```

Expected: all pass.

- [ ] **Step 11: Commit**

```bash
git add src/modules/notifications/logic/entities/web-push-subscription.ts src/modules/notifications/data/web-push-subscription.codec.ts src/modules/notifications/data/notification-target-cipher.ts src/modules/notifications/web/dto/notification.schemas.ts src/modules/notifications/logic/notification-target.service.ts src/modules/notifications/notifications.types.ts src/modules/notifications/notifications.container.ts tests/unit/notifications/web-push-subscription.codec.test.ts tests/unit/notifications/notification-target-cipher.test.ts tests/integration/notifications/notification-target-api.test.ts
git commit -m "feat(notifications): accept structured Web Push subscriptions"
```

---

### Task 3: Atomic active-target limit

**Files:**
- Modify: `src/modules/notifications/logic/ports/notification-target.repository.ts`
- Modify: `src/modules/notifications/data/postgres-notification-target.repository.ts`
- Modify: `src/modules/notifications/logic/notification-target.service.ts`
- Modify: `tests/integration/notifications/notification-target-repository.test.ts`
- Modify: `tests/integration/notifications/notification-target-api.test.ts`
- Test: `tests/integration/notifications/notification-target-repository.test.ts`, `tests/integration/notifications/notification-target-api.test.ts`

**Interfaces:**
- Consumes: `CreateNotificationTargetInput`, `NotificationTargetRecord`, `CORE_TYPES.Db`.
- Produces: `NotificationTargetRepository.createWithinLimit(userId, maxActive, input): Promise<NotificationTargetRecord | null>`; `NotificationTargetService.create` now throws `NOTIFICATION_TARGET_LIMIT_EXCEEDED` when the repository returns `null`.

- [ ] **Step 1: Write the failing concurrent-limit repository test**

Add this test to `tests/integration/notifications/notification-target-repository.test.ts`:

```ts
  it('allows only one concurrent target when the active limit is one', async () => {
    const user = await auth.createUser();
    const attempts = [1, 2, 3, 4, 5].map((value) =>
      repository.createWithinLimit(user.id, 1, {
        userId: user.id,
        platform: 'custom',
        handleCiphertext: `cipher-${value}`,
        handleIv: `iv-${value}`,
        handleAuthTag: `tag-${value}`,
        handleHash: `${value}`.padStart(64, '0'),
        handleHint: `000${value}`,
        label: null,
      }),
    );

    const results = await Promise.all(attempts);
    const created = results.filter((result) => result !== null);

    expect(created).toHaveLength(1);
    expect(results.filter((result) => result === null)).toHaveLength(4);
    expect(await repository.countActive(user.id)).toBe(1);
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/integration/notifications/notification-target-repository.test.ts`

Expected: FAIL because `createWithinLimit` does not exist.

- [ ] **Step 3: Add the repository port method**

In `src/modules/notifications/logic/ports/notification-target.repository.ts`, add this method after `create`:

```ts
  createWithinLimit(
    userId: string,
    maxActive: number,
    input: CreateNotificationTargetInput,
  ): Promise<NotificationTargetRecord | null>;
```

- [ ] **Step 4: Implement the transactional repository method**

In `src/modules/notifications/data/postgres-notification-target.repository.ts`, add `users` to the existing schema-barrel import:

```ts
import { notificationTargets, users } from '@/core/database/schema/index.js';
```

Then add this method after `create`:

```ts
  async createWithinLimit(
    userId: string,
    maxActive: number,
    input: CreateNotificationTargetInput,
  ): Promise<NotificationTargetRecord | null> {
    try {
      return await this.db.transaction(async (tx) => {
        await tx.execute(
          sql`select ${users.id} from ${users} where ${users.id} = ${userId} for update`,
        );

        const [countRow] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(notificationTargets)
          .where(
            and(eq(notificationTargets.userId, userId), isNull(notificationTargets.revokedAt)),
          );

        if ((countRow?.count ?? 0) >= maxActive) {
          return null;
        }

        const [row] = await tx.insert(notificationTargets).values(input).returning();

        if (!row) {
          throw new PersistenceException('PostgreSQL did not return the created target');
        }

        return this.toRecord(row);
      });
    } catch (error) {
      if (error instanceof PersistenceException) {
        throw error;
      }
      if (this.inspector.isUniqueViolation(error)) {
        throw new UniqueConstraintException(
          this.inspector.constraintName(error) ?? 'notification_targets_user_hash_active_unique',
          { cause: error },
        );
      }
      throw new PersistenceException('Failed to create notification target within limit', {
        cause: error,
      });
    }
  }
```

The `FOR UPDATE` user-row lock is transaction-scoped and compatible with PgBouncer transaction pooling. Do not replace it with an advisory lock.

- [ ] **Step 5: Switch the service to the atomic method**

In `src/modules/notifications/logic/notification-target.service.ts`, keep the `TargetLimitException`
class already added in Task 2 (do not declare it twice). Replace the `create` method — including
removing the temporary `countActive` check — with:

```ts
  async create(userId: string, input: CreateTargetInput): Promise<NotificationTargetRecord> {
    const sealed =
      input.platform === 'web'
        ? this.cipher.encrypt(this.codec.encode(input.subscription), input.subscription.endpoint)
        : this.cipher.encrypt(input.handle);

    const created = await this.repository.createWithinLimit(
      userId,
      this.config.notifications.maxTargetsPerUser,
      {
        userId,
        platform: input.platform,
        handleCiphertext: sealed.ciphertext,
        handleIv: sealed.iv,
        handleAuthTag: sealed.authTag,
        handleHash: sealed.hash,
        handleHint: sealed.hint,
        label: input.label ?? null,
      },
    );

    if (created === null) {
      throw new TargetLimitException();
    }

    return created;
  }
```

- [ ] **Step 6: Run the focused tests**

Run:

```bash
npx vitest run tests/integration/notifications/notification-target-repository.test.ts tests/integration/notifications/notification-target-api.test.ts
npm run typecheck
```

Expected: all pass; the existing API limit test still returns `409 NOTIFICATION_TARGET_LIMIT_EXCEEDED`.

- [ ] **Step 7: Commit**

```bash
git add src/modules/notifications/logic/ports/notification-target.repository.ts src/modules/notifications/data/postgres-notification-target.repository.ts src/modules/notifications/logic/notification-target.service.ts tests/integration/notifications/notification-target-repository.test.ts tests/integration/notifications/notification-target-api.test.ts
git commit -m "fix(notifications): serialize target limit checks"
```

---

### Task 4: Web Push sender and provider selection

**Files:**
- Create: `src/modules/notifications/data/notification-queue-name.ts`
- Create: `src/modules/notifications/data/web-push-notification-sender.ts`
- Modify: `src/modules/notifications/data/notification-delivery.queue.ts`
- Modify: `src/modules/notifications/logic/notification-delivery.worker.ts`
- Modify: `src/modules/notifications/notifications.container.ts`
- Modify: `src/modules/notifications/notifications.types.ts`
- Create: `tests/unit/notifications/web-push-notification-sender.test.ts`
- Test: `tests/unit/notifications/web-push-notification-sender.test.ts`, `tests/unit/notifications/notification-delivery.worker.test.ts`

**Interfaces:**
- Consumes: `NotificationDelivery`, `NotificationSender`, `WebPushSubscriptionCodec`, `NotificationConfig` VAPID fields.
- Produces: `NOTIFICATION_QUEUE_NAME`; `WebPushNotificationSender` bound when `provider === 'webpush'`; `LoggingNotificationSender` bound when `provider === 'logging'`.

- [ ] **Step 1: Write the failing Web Push sender test**

Create `tests/unit/notifications/web-push-notification-sender.test.ts`:

```ts
import * as webpush from 'web-push';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import { DomainException } from '@/core/errors/domain.error.js';
import { WebPushNotificationSender } from '@/modules/notifications/data/web-push-notification-sender.js';
import { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';

vi.mock('web-push', () => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(async () => ({ statusCode: 201, body: '', headers: {} })),
  WebPushError: class WebPushError extends Error {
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
  },
}));

const subscription = {
  endpoint: 'https://push.example.com/endpoint-1234',
  keys: { p256dh: 'cDI1NmRoLXZhbHVl', auth: 'YXV0aC12YWx1ZQ' },
} as const;

const delivery = {
  deliveryId: 'aabbccdd-aabb-ccdd-eeff-001122334455',
  targetId: 'target-1',
  platform: 'web' as const,
  handleHash: 'a'.repeat(64),
  handle: new WebPushSubscriptionCodec().encode(subscription),
  type: 'mention_created' as const,
  chatId: 'chat-1',
  messageId: 'message-1',
  senderId: 'sender-1',
  mentionedUserId: 'user-1',
  occurredAt: '2026-11-24T10:00:00.000Z',
};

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
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(webpush.sendNotification).mockResolvedValue({
      statusCode: 201,
      body: '',
      headers: {},
    });
  });

  it('initializes VAPID once and sends an IDs-only payload', async () => {
    const { sender } = senderWith();

    await sender.send(delivery);

    expect(webpush.setVapidDetails).toHaveBeenCalledWith(
      'mailto:admin@example.com',
      'public-key',
      'private-key',
    );
    expect(webpush.sendNotification).toHaveBeenCalledTimes(1);

    const [sentSubscription, rawPayload, options] = vi.mocked(webpush.sendNotification).mock
      .calls[0] as [unknown, string, Record<string, unknown>];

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
    const error = new webpush.WebPushError('gone', 410, {}, '', subscription.endpoint);
    vi.mocked(webpush.sendNotification).mockRejectedValueOnce(error);

    await expect(sender.send(delivery)).rejects.toBeInstanceOf(DomainException);

    const logged = JSON.stringify(logger.warn.mock.calls[0] ?? []);
    expect(logged).toContain('410');
    expect(logged).not.toContain(subscription.endpoint);
    expect(logged).not.toContain(subscription.keys.p256dh);
    expect(logged).not.toContain(subscription.keys.auth);
    expect(logged).not.toContain('private-key');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/notifications/web-push-notification-sender.test.ts`

Expected: FAIL because `web-push-notification-sender.ts` does not exist.

- [ ] **Step 3: Add the shared queue name**

Create `src/modules/notifications/data/notification-queue-name.ts`:

```ts
export const NOTIFICATION_QUEUE_NAME = 'notification-delivery';
```

In `src/modules/notifications/data/notification-delivery.queue.ts`, remove `const QUEUE_NAME = 'notification-delivery';`, add:

```ts
import { NOTIFICATION_QUEUE_NAME } from '@/modules/notifications/data/notification-queue-name.js';
```

and replace `new Queue<NotificationDeliveryJob>(QUEUE_NAME, ...)` with `new Queue<NotificationDeliveryJob>(NOTIFICATION_QUEUE_NAME, ...)`.

In `src/modules/notifications/logic/notification-delivery.worker.ts`, remove `const QUEUE_NAME = 'notification-delivery';`, add:

```ts
import { NOTIFICATION_QUEUE_NAME } from '@/modules/notifications/data/notification-queue-name.js';
```

and replace `new Worker<{ outboxId: string }>(QUEUE_NAME, ...)` with `new Worker<{ outboxId: string }>(NOTIFICATION_QUEUE_NAME, ...)`.

- [ ] **Step 4: Add the Web Push sender**

Create `src/modules/notifications/data/web-push-notification-sender.ts`:

```ts
import * as webpush from 'web-push';
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import type {
  NotificationDelivery,
  NotificationSender,
} from '@/core/notifications/notification-sender.js';
import type { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

const PUSH_TTL_SECONDS = 86_400;

class WebPushDeliveryException extends DomainException {
  readonly code = ErrorCode.INTERNAL_ERROR;

  constructor(message: string, cause: unknown) {
    super(message, { cause });
  }
}

/** Sends IDs-only Web Push messages through the provider-agnostic sender port. */
@injectable()
export class WebPushNotificationSender implements NotificationSender {
  constructor(
    @inject(CORE_TYPES.Config) config: AppConfig,
    @inject(NOTIFICATION_TYPES.WebPushSubscriptionCodec)
    private readonly codec: WebPushSubscriptionCodec,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
  ) {
    const { vapidSubject, vapidPublicKey, vapidPrivateKey } = config.notifications;

    if (!(vapidSubject && vapidPublicKey && vapidPrivateKey)) {
      throw new Error('Web Push sender requires VAPID configuration');
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  }

  async send(input: NotificationDelivery): Promise<void> {
    const subscription = this.codec.decode(input.handle);
    const payload = JSON.stringify({
      type: input.type,
      chatId: input.chatId,
      messageId: input.messageId,
      senderId: input.senderId,
      ...(input.mentionedUserId === null ? {} : { mentionedUserId: input.mentionedUserId }),
      occurredAt: input.occurredAt,
    });

    try {
      await webpush.sendNotification(subscription, payload, {
        TTL: PUSH_TTL_SECONDS,
        topic: input.deliveryId.replaceAll('-', ''),
      });
    } catch (error) {
      const statusCode = this.statusCodeOf(error);
      const context: Record<string, unknown> = {
        deliveryId: input.deliveryId,
        targetId: input.targetId,
        handleHash: input.handleHash,
        platform: input.platform,
      };

      if (statusCode !== undefined) {
        context['statusCode'] = statusCode;
      }

      this.logger.warn(context, 'Web Push delivery failed');
      throw new WebPushDeliveryException('Web Push delivery failed', error);
    }
  }

  private statusCodeOf(error: unknown): number | undefined {
    return error instanceof webpush.WebPushError ? error.statusCode : undefined;
  }
}
```

- [ ] **Step 5: Select the provider in the container**

In `src/modules/notifications/notifications.types.ts`, add:

```ts
  WebPushNotificationSender: Symbol.for('Notifications.WebPushNotificationSender'),
  LoggingNotificationSender: Symbol.for('Notifications.LoggingNotificationSender'),
```

In `src/modules/notifications/notifications.container.ts`, add imports:

```ts
import { WebPushNotificationSender } from '@/modules/notifications/data/web-push-notification-sender.js';
```

Replace lines 49–51:

```ts
    this.bind<NotificationSender>(CORE_TYPES.NotificationSender)
      .to(LoggingNotificationSender)
      .inSingletonScope();
```

with:

```ts
    this.bind<LoggingNotificationSender>(NOTIFICATION_TYPES.LoggingNotificationSender)
      .to(LoggingNotificationSender)
      .inSingletonScope();
    this.bind<WebPushNotificationSender>(NOTIFICATION_TYPES.WebPushNotificationSender)
      .to(WebPushNotificationSender)
      .inSingletonScope();

    const sender =
      config.notifications.provider === 'webpush'
        ? this.get<WebPushNotificationSender>(NOTIFICATION_TYPES.WebPushNotificationSender)
        : this.get<LoggingNotificationSender>(NOTIFICATION_TYPES.LoggingNotificationSender);

    this.bind<NotificationSender>(CORE_TYPES.NotificationSender).toConstantValue(sender);
```

- [ ] **Step 6: Run focused tests and typecheck**

Run:

```bash
npx vitest run tests/unit/notifications/web-push-notification-sender.test.ts tests/unit/notifications/notification-delivery.worker.test.ts
npm run typecheck
```

Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add src/modules/notifications/data/notification-queue-name.ts src/modules/notifications/data/web-push-notification-sender.ts src/modules/notifications/data/notification-delivery.queue.ts src/modules/notifications/logic/notification-delivery.worker.ts src/modules/notifications/notifications.container.ts src/modules/notifications/notifications.types.ts tests/unit/notifications/web-push-notification-sender.test.ts
git commit -m "feat(notifications): add Web Push sender with provider selection"
```

---

### Task 5: Drained and periodic reconciliation

**Files:**
- Modify: `src/modules/notifications/logic/notification-reconciler.service.ts`
- Modify: `src/modules/notifications/notifications.module.ts`
- Modify: `tests/unit/notifications/notification-reconciler.test.ts`
- Test: `tests/unit/notifications/notification-reconciler.test.ts`, `tests/unit/notifications/notification-delivery.worker.test.ts`

**Interfaces:**
- Consumes: `NotificationOutboxRepository.findPending(limit)`, `NotificationDeliveryQueue.enqueue(outboxId)`, `NotificationConfig.reconcileBatchSize`, `NotificationConfig.relayIntervalMs`.
- Produces: `NotificationReconciler.requeuePending(): Promise<number>` drains all batches and returns attempted count; `startRelay(): void`; `stopRelay(): void`.

- [ ] **Step 1: Replace the reconciler tests**

Replace `tests/unit/notifications/notification-reconciler.test.ts` with:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationReconciler } from '@/modules/notifications/logic/notification-reconciler.service.js';

function setup(findPending: ReturnType<typeof vi.fn>) {
  const queue = { enqueue: vi.fn(async () => undefined) };
  const logger = { warn: vi.fn(), error: vi.fn() };
  const config = { notifications: { reconcileBatchSize: 2, relayIntervalMs: 60000 } };
  const reconciler = new NotificationReconciler(
    { findPending } as never,
    queue as never,
    logger as never,
    config as never,
  );

  return { reconciler, queue, logger };
}

describe('NotificationReconciler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('drains every pending batch with stable outbox ids', async () => {
    const findPending = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'row1' }, { id: 'row2' }])
      .mockResolvedValueOnce([{ id: 'row3' }])
      .mockResolvedValueOnce([]);
    const { reconciler, queue } = setup(findPending);

    expect(await reconciler.requeuePending()).toBe(3);
    expect(findPending).toHaveBeenCalledTimes(3);
    expect(findPending).toHaveBeenCalledWith(2);
    expect(queue.enqueue.mock.calls.map((call) => call[0])).toEqual(['row1', 'row2', 'row3']);
  });

  it('logs individual enqueue failures and continues the drain', async () => {
    const findPending = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'row1' }, { id: 'row2' }])
      .mockResolvedValueOnce([]);
    const queue = {
      enqueue: vi.fn((id: string) =>
        id === 'row1' ? Promise.reject(new Error('redis down')) : Promise.resolve(),
      ),
    };
    const logger = { warn: vi.fn(), error: vi.fn() };
    const config = { notifications: { reconcileBatchSize: 2, relayIntervalMs: 60000 } };
    const reconciler = new NotificationReconciler(
      { findPending } as never,
      queue as never,
      logger as never,
      config as never,
    );

    expect(await reconciler.requeuePending()).toBe(2);
    expect(findPending).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ outboxId: 'row1' }),
      'Notification reconciliation enqueue failed',
    );
  });

  it('stops a drain when no row can be enqueued', async () => {
    const findPending = vi.fn().mockResolvedValue([{ id: 'row1' }, { id: 'row2' }]);
    const queue = { enqueue: vi.fn(async () => Promise.reject(new Error('redis down'))) };
    const logger = { warn: vi.fn(), error: vi.fn() };
    const config = { notifications: { reconcileBatchSize: 2, relayIntervalMs: 60000 } };
    const reconciler = new NotificationReconciler(
      { findPending } as never,
      queue as never,
      logger as never,
      config as never,
    );

    expect(await reconciler.requeuePending()).toBe(2);
    expect(findPending).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ batchSize: 2 }),
      'Notification reconciliation made no progress',
    );
  });

  it('runs periodic drains without overlapping', async () => {
    let release: (() => void) | undefined;
    const blocked = new Promise<unknown[]>((resolve) => {
      release = () => resolve([]);
    });
    const findPending = vi.fn().mockImplementationOnce(() => blocked).mockResolvedValue([]);
    const { reconciler } = setup(findPending);

    reconciler.startRelay();
    await vi.advanceTimersByTimeAsync(120000);

    expect(findPending).toHaveBeenCalledTimes(1);

    release?.();
    await Promise.resolve();
    reconciler.stopRelay();
  });

  it('stops the relay timer', async () => {
    const findPending = vi.fn().mockResolvedValue([]);
    const { reconciler } = setup(findPending);

    reconciler.startRelay();
    reconciler.stopRelay();
    await vi.advanceTimersByTimeAsync(120000);

    expect(findPending).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/unit/notifications/notification-reconciler.test.ts`

Expected: FAIL because the constructor takes three arguments and `startRelay`/`stopRelay` do not exist.

- [ ] **Step 3: Replace the reconciler**

Replace `src/modules/notifications/logic/notification-reconciler.service.ts` with:

```ts
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { NotificationDeliveryQueue } from '@/modules/notifications/data/notification-delivery.queue.js';
import type { NotificationOutboxRepository } from '@/modules/notifications/logic/ports/notification-outbox.repository.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

/** Drains due outbox rows after startup and periodically thereafter. */
@injectable()
export class NotificationReconciler {
  private running = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @inject(NOTIFICATION_TYPES.NotificationOutboxRepository)
    private readonly outbox: NotificationOutboxRepository,
    @inject(NOTIFICATION_TYPES.NotificationDeliveryQueue)
    private readonly queue: NotificationDeliveryQueue,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async requeuePending(): Promise<number> {
    if (this.running) {
      return 0;
    }

    this.running = true;
    let attempted = 0;

    try {
      for (;;) {
        const batchSize = this.config.notifications.reconcileBatchSize;
        const rows = await this.outbox.findPending(batchSize);

        if (rows.length === 0) {
          break;
        }

        let succeeded = 0;

        for (const row of rows) {
          try {
            await this.queue.enqueue(row.id);
            succeeded += 1;
          } catch (error) {
            this.logger.warn(
              { err: error, outboxId: row.id },
              'Notification reconciliation enqueue failed',
            );
          }
        }

        attempted += rows.length;

        if (succeeded === 0) {
          this.logger.warn({ batchSize }, 'Notification reconciliation made no progress');
          break;
        }

        if (rows.length < batchSize) {
          break;
        }
      }
    } finally {
      this.running = false;
    }

    return attempted;
  }

  startRelay(): void {
    if (this.timer !== null) {
      return;
    }

    this.timer = setInterval(() => {
      void this.requeuePending().catch((error: unknown) => {
        this.logger.error({ err: error }, 'Notification relay failed');
      });
    }, this.config.notifications.relayIntervalMs);
    this.timer.unref();
  }

  stopRelay(): void {
    if (this.timer === null) {
      return;
    }

    clearInterval(this.timer);
    this.timer = null;
  }
}
```

- [ ] **Step 4: Start and stop the relay in the module**

In `src/modules/notifications/notifications.module.ts`, replace `configure` and `dispose` with:

```ts
  async configure(): Promise<void> {
    const reconciler = this.container.get<NotificationReconciler>(
      NOTIFICATION_TYPES.NotificationReconciler,
    );

    await reconciler.requeuePending();
    reconciler.startRelay();

    await this.container
      .get<NotificationDeliveryWorker>(NOTIFICATION_TYPES.NotificationDeliveryWorker)
      .start();
  }

  async dispose(): Promise<void> {
    this.container.get<NotificationReconciler>(NOTIFICATION_TYPES.NotificationReconciler).stopRelay();

    await this.container
      .get<NotificationDeliveryWorker>(NOTIFICATION_TYPES.NotificationDeliveryWorker)
      .close();
    await this.container
      .get<NotificationDeliveryQueue>(NOTIFICATION_TYPES.NotificationDeliveryQueue)
      .close();
    this.container.unbindAll();
  }
```

- [ ] **Step 5: Run focused tests and typecheck**

Run:

```bash
npx vitest run tests/unit/notifications/notification-reconciler.test.ts tests/unit/notifications/notification-delivery.worker.test.ts
npm run typecheck
```

Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add src/modules/notifications/logic/notification-reconciler.service.ts src/modules/notifications/notifications.module.ts tests/unit/notifications/notification-reconciler.test.ts
git commit -m "fix(notifications): drain and relay pending outbox rows"
```

---

### Task 6: OpenAPI and operator documentation

**Files:**
- Modify: `src/modules/notifications/web/dto/notification.openapi.ts`
- Modify: `.env.example`
- Modify: `README.md`
- Test: `tests/integration/notifications/notification-target-api.test.ts`

**Interfaces:**
- Consumes: `createTargetSchema`, `commonErrorResponses`, `conflictErrorResponse`, `successEnvelope`.
- Produces: documented structured web target request and shared error responses; operator-facing VAPID and relay configuration.

- [ ] **Step 1: Replace notification OpenAPI contracts**

Replace `src/modules/notifications/web/dto/notification.openapi.ts` with:

```ts
/// <reference types="zod-openapi" />
import { z } from 'zod';
import {
  commonErrorResponses,
  conflictErrorResponse,
  noContentResponse,
  successEnvelope,
} from '@/core/http/openapi/openapi.schemas.js';
import type { OpenApiResponseContract, RouteContract } from '@/core/http/openapi/openapi.types.js';
import {
  createTargetSchema,
  targetParamsSchema,
  targetSchema,
} from '@/modules/notifications/web/dto/notification.schemas.js';

const bearerSecurity = [{ bearerAuth: [] }] as const;

const targetResponse = (description: string): OpenApiResponseContract => ({
  description,
  schema: successEnvelope(targetSchema, 'NotificationTargetResponse'),
});

export const notificationContracts = {
  createTarget: {
    operationId: 'notifications.createTarget',
    tags: ['Notifications'],
    summary: 'Register a notification delivery target',
    security: bearerSecurity,
    request: { body: createTargetSchema },
    responses: {
      201: targetResponse('Target registered'),
      409: conflictErrorResponse,
      ...commonErrorResponses,
    },
  },
  listTargets: {
    operationId: 'notifications.listTargets',
    tags: ['Notifications'],
    summary: 'List active notification targets',
    security: bearerSecurity,
    responses: {
      200: {
        description: 'Active targets',
        schema: successEnvelope(z.array(targetSchema), 'NotificationTargetListResponse'),
      },
      ...commonErrorResponses,
    },
  },
  revokeTarget: {
    operationId: 'notifications.revokeTarget',
    tags: ['Notifications'],
    summary: 'Revoke a notification target',
    security: bearerSecurity,
    request: { params: targetParamsSchema },
    responses: {
      204: noContentResponse,
      ...commonErrorResponses,
    },
  },
} satisfies Record<string, RouteContract>;
```

- [ ] **Step 2: Update `.env.example`**

Replace lines 193–199 of `.env.example` with:

```dotenv
# Notification targets, Web Push delivery, and durable delivery outbox
NOTIFICATIONS_ENABLED=true
NOTIFICATION_TARGET_ENCRYPTION_KEY=replace-with-base64url-32-byte-key
NOTIFICATION_PROVIDER=webpush
NOTIFICATION_VAPID_SUBJECT=mailto:admin@example.com
NOTIFICATION_VAPID_PUBLIC_KEY=replace-with-vapid-public-key
NOTIFICATION_VAPID_PRIVATE_KEY=replace-with-vapid-private-key
NOTIFICATION_MAX_TARGETS_PER_USER=20
NOTIFICATION_QUEUE_CONCURRENCY=5
NOTIFICATION_MAX_ATTEMPTS=5
NOTIFICATION_BACKOFF_MS=1000
NOTIFICATION_RECONCILE_BATCH_SIZE=500
NOTIFICATION_RELAY_INTERVAL_MS=60000
```

- [ ] **Step 3: Update the README notification behavior section**

Replace lines 556–559 of `README.md` with:

```markdown
Web Push is the default `NOTIFICATION_PROVIDER`. The sender encrypts the payload with VAPID and
delivers only identifiers: event type, chat, message, sender, time, and the mentioned user when
present. Clients fetch message details through authenticated endpoints, so message bodies,
previews, encryption keys, and E2EE material are never pushed. `NOTIFICATION_PROVIDER=logging`
keeps the old fake sender for local development and tests; there is no silent fallback.
```

Replace lines 548–554 of `README.md` with:

```markdown
Each recipient/type pair is written to a durable outbox row with `pending`, `sent`, `failed`, or
`dead` status, an attempt count, and attempt timestamps. BullMQ retries failed deliveries with
exponential backoff; after `NOTIFICATION_MAX_ATTEMPTS` the row is marked `dead`. Due `pending`
rows are re-enqueued in batches at startup until the backlog is drained and then every
`NOTIFICATION_RELAY_INTERVAL_MS`; a batch that cannot enqueue anything stops and retries on the
next interval. Only the newest active target per user is used for a given event.
```

In the target table description, add after the `POST` row paragraph:

```markdown
For `platform: "web"`, send `{ "platform": "web", "subscription": { "endpoint": "https://...", "p256dh": "...", "auth": "..." }, "label": "..." }` instead of `handle`. Re-registering an endpoint while its target is active returns `409 CONFLICT`; revoke the old target first.
```

- [ ] **Step 4: Update the README configuration table**

Replace the notification configuration table at lines 854–867 with:

```markdown
### Notifications

| Variable                             | Default               | Purpose                                                            |
| ------------------------------------ | --------------------- | ------------------------------------------------------------------ |
| `NOTIFICATIONS_ENABLED`              | `true`                | Mount target routes and start the delivery worker.                 |
| `NOTIFICATION_TARGET_ENCRYPTION_KEY` | required when enabled | Base64url-encoded 32-byte AES-256 key for target handles.           |
| `NOTIFICATION_PROVIDER`              | `webpush`             | Selects `webpush` or the explicit `logging` test adapter.            |
| `NOTIFICATION_VAPID_SUBJECT`         | required for webpush  | `mailto:` or HTTPS VAPID subject.                                   |
| `NOTIFICATION_VAPID_PUBLIC_KEY`      | required for webpush  | Base64url VAPID public key.                                        |
| `NOTIFICATION_VAPID_PRIVATE_KEY`     | required for webpush  | Base64url VAPID private key.                                       |
| `NOTIFICATION_MAX_TARGETS_PER_USER`  | `20`                  | Maximum active targets per user.                                   |
| `NOTIFICATION_QUEUE_CONCURRENCY`     | `5`                   | BullMQ delivery worker concurrency.                                |
| `NOTIFICATION_MAX_ATTEMPTS`          | `5`                   | Delivery attempts before an outbox row is marked `dead`.            |
| `NOTIFICATION_BACKOFF_MS`            | `1000`                | Initial exponential backoff delay for a failed delivery.            |
| `NOTIFICATION_RECONCILE_BATCH_SIZE`  | `500`                 | Maximum pending rows loaded per reconciliation batch.               |
| `NOTIFICATION_RELAY_INTERVAL_MS`     | `60000`               | Periodic pending-row relay interval.                                |

Generate the target encryption key with the same command as the other 32-byte keys above. Generate
VAPID keys with `npx web-push generate-vapid-keys`; the public key is safe to share with clients,
but the private key is a secret. With notifications disabled the key is not required, no worker or
queue is created, and target routes return `404`.
```

- [ ] **Step 5: Run focused verification**

Run:

```bash
npx vitest run tests/integration/notifications/notification-target-api.test.ts
npm run lint
```

Expected: tests pass; Biome reports no errors on changed files.

- [ ] **Step 6: Commit**

```bash
git add src/modules/notifications/web/dto/notification.openapi.ts .env.example README.md
git commit -m "docs(notifications): document Web Push configuration"
```

---

### Task 7: Full verification, OpenAPI check, and smoke test

**Files:**
- No permanent source changes expected.
- Temporary: `/tmp/opencode/notifications-openapi.json`

**Interfaces:**
- Consumes: all previous tasks.
- Produces: verified working tree and documented verification evidence.

- [ ] **Step 1: Run full verification**

Run: `npm run verify`

Expected: typecheck, lint, build, and all tests pass. Record the test file and test counts from the output.

- [ ] **Step 2: Check Drizzle schema drift**

Run: `npm run db:check`

Expected: no drift reported.

- [ ] **Step 3: Start the API in logging mode**

Run in the background:

```bash
NOTIFICATION_PROVIDER=logging npm run dev > /tmp/opencode/notifications-dev.log 2>&1 &
echo $! > /tmp/opencode/notifications-dev.pid
for _ in $(seq 1 60); do grep -q '4000' /tmp/opencode/notifications-dev.log && break; sleep 1; done
cat /tmp/opencode/notifications-dev.log
```

Expected: the log contains the API listening on port `4000`.

- [ ] **Step 4: Check the generated OpenAPI document**

Run:

```bash
curl -fsS http://localhost:4000/api/openapi.json > /tmp/opencode/notifications-openapi.json
node -e "const d=require('/tmp/opencode/notifications-openapi.json'); const ops=Object.entries(d.paths).flatMap(([p,v])=>Object.entries(v).map(([m,o])=>({p,m,id:o.operationId}))).filter(x=>String(x.id).startsWith('notifications.')); const ids=ops.map(x=>x.id); if(ids.length!==3||new Set(ids).size!==3) throw new Error('unexpected notification operations: '+JSON.stringify(ids)); const codes=d.components.schemas.ApiErrorBody.properties.code.enum; for(const code of ['NOTIFICATION_TARGET_NOT_FOUND','NOTIFICATION_TARGET_LIMIT_EXCEEDED']) { if(!codes.includes(code)) throw new Error('missing error code '+code); } console.log(ids.join('\n'));"
```

Expected: exactly `notifications.createTarget`, `notifications.listTargets`, and `notifications.revokeTarget`, each once; both notification error codes are present.

- [ ] **Step 5: Smoke-test target HTTP behavior**

Run:

```bash
npx vitest run tests/integration/notifications/notification-target-api.test.ts
```

Expected: target create/list/revoke succeeds for a structured web target, malformed subscription returns `400 VALIDATION_ERROR`, another user's target returns `404`, and the limit path returns `409 NOTIFICATION_TARGET_LIMIT_EXCEEDED`.

- [ ] **Step 6: Stop and clean up**

Run:

```bash
PID=$(cat /tmp/opencode/notifications-dev.pid)
pkill -P "$PID" || true
kill "$PID" || true
rm -f /tmp/opencode/notifications-openapi.json /tmp/opencode/notifications-dev.log /tmp/opencode/notifications-dev.pid
git status --short --branch
```

Expected: no API process remains, the temporary file is removed, and the working tree is clean apart from any verification fixes committed in this task.

- [ ] **Step 7: Commit verification fixes only if any were needed**

```bash
git add -A
git commit -m "fix(notifications): address verification findings"
```

Skip this step when no fixes were required.

---

## Execution Notes

- Each task must end with a green focused test run before its commit.
- If a task reveals hidden complexity that changes the architecture, stop and return to the spec instead of improvising.
- Do not push. Report the final commit range, verification evidence, and remaining risks.
