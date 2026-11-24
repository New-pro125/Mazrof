# Notifications Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the reusable server-side notification foundation: typed events, an encrypted target registry, a durable outbox, best-effort message/mention producers, and a BullMQ delivery worker behind a provider-agnostic sender port.

**Architecture:** A new `notifications` module implements core publisher/sender ports and owns its data, services, router, and worker. The messages module implements two narrow core reader ports so notifications can resolve recipients and recheck mute without importing messages internals. Message sends publish best-effort events; the outbox is the source of truth and a stable BullMQ job ID makes retries and startup reconciliation idempotent.

**Tech Stack:** Node 24, TypeScript 7.0.2, ESM (`@/` aliases, `.js` relative imports), Express 5, Inversify 8, Drizzle ORM + PostgreSQL, Redis/BullMQ, Zod 4, pino, Biome, Vitest/Supertest.

**Spec:** `docs/superpowers/specs/2026-11-24-notifications-design.md`

## Global Constraints

- Node `>=24`; TypeScript `7.0.2`; ESM with `@/...` aliases and explicit `.js` extensions on relative imports.
- Biome: single quotes, semicolons, trailing commas, 2-space indentation, 100-character lines.
- Prefer `unknown` over `any`; put behavior in classes; use `@injectable()` plus constructor injection with `@inject(TYPE_SYMBOL)`.
- Modules depend only on `core`, never on each other. Cross-module behavior goes through core ports bound to the root container.
- Controllers are request-scoped and resolved from `req.container`; all JSON responses go through `ApiResponse`.
- Every route is registered with `DocumentedRouter` and a shared Zod schema; no second documentation schema.
- `ErrorMapper` is the only place that chooses HTTP status codes. Domain errors carry codes only.
- Drizzle is the only application data-access layer; `CORE_TYPES.PgPool` is reserved for health/migrations.
- Schema conventions: plural snake_case tables, `uuidv7()` PKs, `timestamptz`, `created_at`/`updated_at`, explicit constraint/index names.
- No push provider SDK in this phase; the only sender binding is a fake/logging adapter.
- No secrets in commits; `.env.example` contains placeholders only. Do not push.
- Definition of done includes `npm run verify`, `npm run db:check`, endpoint smoke tests, and temporary-user cleanup.

## Review Focus

- **Recipient mutes after publish but before delivery** must suppress the send; pinned by the worker recheck test in Task 6.
- **Target revoked after publish** must suppress delivery without a job failure; pinned by the revoked-target test in Task 6.
- **Publisher failure** must never fail a stored message; pinned by the forced-throw test in Task 4.
- **Raw handles and message bodies** must never be logged or stored in outbox payloads; pinned by the cipher/redaction tests in Tasks 2, 5, and 6.
- **Enqueue failure between commit and job creation** must leave the row `pending` and be repaired by startup reconciliation; pinned by the reconciliation test in Task 6.

---

## File Structure

Create:

- `src/core/notifications/notification-event.ts` — event union + Zod schema.
- `src/core/notifications/notification-publisher.ts` — publisher port.
- `src/core/notifications/notification-sender.ts` — sender port and delivery input.
- `src/core/notifications/notification-recipient.reader.ts` — active-member reader port.
- `src/core/notifications/notification-mute.reader.ts` — mute reader port.
- `src/core/database/schema/notifications.schema.ts` — two Drizzle tables.
- `src/modules/notifications/notifications.types.ts` —DI symbols.
- `src/modules/notifications/notifications.container.ts` — child container and root bindings.
- `src/modules/notifications/notifications.module.ts` — module lifecycle.
- `src/modules/notifications/data/notification-target-cipher.ts` — AES-256-GCM handle encryption.
- `src/modules/notifications/data/ports/notification-target.repository.ts` — target repository port.
- `src/modules/notifications/data/ports/notification-outbox.repository.ts` — outbox repository port.
- `src/modules/notifications/data/postgres-notification-target.repository.ts` — Drizzle target repository.
- `src/modules/notifications/data/postgres-notification-outbox.repository.ts` — Drizzle outbox repository.
- `src/modules/notifications/data/notification-delivery.queue.ts` — BullMQ queue wrapper.
- `src/modules/notifications/data/logging-notification-sender.ts` — fake sender.
- `src/modules/notifications/logic/entities/notification-target-record.ts` — target domain record.
- `src/modules/notifications/logic/entities/notification-outbox-record.ts` — outbox domain record.
- `src/modules/notifications/logic/notification-target.service.ts` — target registry service.
- `src/modules/notifications/logic/notification-publisher.service.ts` — fan-out/idempotent publisher.
- `src/modules/notifications/logic/notification-delivery.worker.ts` — BullMQ worker.
- `src/modules/notifications/logic/notification-reconciler.service.ts` — startup requeue.
- `src/core/notifications/noop-notification-publisher.ts` — temporary default publisher bound by messages.
- `src/modules/messages/logic/notification-recipient.service.ts` — core recipient reader implementation.
- `src/modules/messages/logic/notification-mute.service.ts` — core mute reader implementation.
- `src/modules/notifications/web/dto/notification.schemas.ts` — request/response Zod schemas.
- `src/modules/notifications/web/dto/notification.openapi.ts` — route contracts.
- `src/modules/notifications/web/notification-target.controller.ts` — request-scoped handlers.
- `src/modules/notifications/web/notifications.router.ts` — documented router.
- Tests under `tests/unit/notifications/` and `tests/integration/notifications/`.

Modify:

- `src/core/container/core.types.ts`
- `src/core/config/app.config.ts`
- `src/types/env.d.ts`
- `src/core/errors/error-code.ts`
- `src/core/errors/error-mapper.ts`
- `src/core/database/schema/index.ts`
- `src/app/application.ts`
- `src/modules/messages/logic/mention.service.ts`
- `src/modules/messages/logic/message.service.ts`
- `src/modules/messages/messages.container.ts`
- `src/modules/messages/messages.types.ts`
- `tests/helpers/test-app.ts`
- `.env.example`
- `README.md`

---

### Task 1: Core contracts, configuration, errors, and schema

**Files:**
- Create: `src/core/notifications/notification-event.ts`
- Create: `src/core/notifications/notification-publisher.ts`
- Create: `src/core/notifications/notification-sender.ts`
- Create: `src/core/notifications/notification-recipient.reader.ts`
- Create: `src/core/notifications/notification-mute.reader.ts`
- Create: `src/core/database/schema/notifications.schema.ts`
- Modify: `src/core/container/core.types.ts:1-36`
- Modify: `src/core/config/app.config.ts`
- Modify: `src/types/env.d.ts`
- Modify: `src/core/errors/error-code.ts`
- Modify: `src/core/errors/error-mapper.ts:20-62`
- Modify: `src/core/database/schema/index.ts`
- Modify: `tests/helpers/test-app.ts:34-57`
- Test: `tests/unit/notifications/notification-event-schema.test.ts`
- Test: `tests/unit/notifications/notification-config.test.ts`

**Interfaces:**
- Consumes: `EnvironmentReader`, `ErrorCode`, `DomainException`, existing schema/mapper patterns.
- Produces: `NotificationEvent` union and `notificationEventSchema`; `NotificationPublisher`, `NotificationSender`, `NotificationDelivery`, `NotificationRecipientReader`, `NotificationMuteReader`; `AppConfig.notifications: NotificationConfig`; `notificationTargets`/`notificationOutbox` tables; new error codes.

- [ ] **Step 1: Write the failing tests**

`tests/unit/notifications/notification-event-schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { notificationEventSchema } from '@/core/notifications/notification-event.js';

const at = '2026-11-24T10:00:00.000Z';

describe('notificationEventSchema', () => {
  it('accepts each event type', () => {
    const ids = {
      chatId: '019a0000-0000-7000-8000-000000000001',
      messageId: '019a0000-0000-7000-8000-000000000002',
      senderId: '019a0000-0000-7000-8000-000000000003',
    };

    expect(
      notificationEventSchema.parse({ type: 'message_created', ...ids, occurredAt: at }),
    ).toMatchObject({ type: 'message_created' });
    expect(
      notificationEventSchema.parse({
        type: 'message_reply',
        ...ids,
        replyToMessageId: '019a0000-0000-7000-8000-000000000004',
        occurredAt: at,
      }),
    ).toMatchObject({ type: 'message_reply' });
    expect(
      notificationEventSchema.parse({
        type: 'mention_created',
        ...ids,
        mentionedUserIds: ['019a0000-0000-7000-8000-000000000005'],
        occurredAt: at,
      }),
    ).toMatchObject({ type: 'mention_created' });
  });

  it('rejects unknown keys and empty mention arrays', () => {
    const ids = {
      chatId: '019a0000-0000-7000-8000-000000000001',
      messageId: '019a0000-0000-7000-8000-000000000002',
      senderId: '019a0000-0000-7000-8000-000000000003',
    };

    expect(() =>
      notificationEventSchema.parse({ type: 'message_created', ...ids, occurredAt: at, body: 'x' }),
    ).toThrow();
    expect(() =>
      notificationEventSchema.parse({
        type: 'mention_created',
        ...ids,
        mentionedUserIds: [],
        occurredAt: at,
      }),
    ).toThrow();
  });
});
```

`tests/unit/notifications/notification-config.test.ts`:

```ts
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
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/notifications`
Expected: FAIL — modules do not exist.

- [ ] **Step 3: Implement core event and port contracts**

`src/core/notifications/notification-event.ts`:

```ts
import { z } from 'zod';

const ids = {
  chatId: z.uuid(),
  messageId: z.uuid(),
  senderId: z.uuid(),
} as const;

export const notificationEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message_created'), ...ids, occurredAt: z.iso.datetime() }).strict(),
  z
    .object({
      type: z.literal('message_reply'),
      ...ids,
      replyToMessageId: z.uuid(),
      occurredAt: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      type: z.literal('mention_created'),
      ...ids,
      mentionedUserIds: z.array(z.uuid()).min(1),
      occurredAt: z.iso.datetime(),
    })
    .strict(),
]);

export type NotificationEvent = z.infer<typeof notificationEventSchema>;
export type NotificationEventType = NotificationEvent['type'];
```

`src/core/notifications/notification-publisher.ts`:

```ts
import type { NotificationEvent } from '@/core/notifications/notification-event.js';

export interface NotificationPublisher {
  publish(event: NotificationEvent): Promise<void>;
}
```

`src/core/notifications/notification-sender.ts`:

```ts
import type { NotificationEventType } from '@/core/notifications/notification-event.js';

export interface NotificationDelivery {
  readonly deliveryId: string;
  readonly targetId: string;
  readonly platform: 'web' | 'ios' | 'android' | 'custom';
  readonly handleHash: string;
  readonly handle: string;
  readonly type: NotificationEventType;
  readonly chatId: string;
  readonly messageId: string;
  readonly senderId: string;
  readonly mentionedUserId: string | null;
  readonly occurredAt: string;
}

export interface NotificationSender {
  send(input: NotificationDelivery): Promise<void>;
}
```

`src/core/notifications/notification-recipient.reader.ts`:

```ts
export interface NotificationRecipientReader {
  listActiveUserIds(chatId: string): Promise<string[]>;
}
```

`src/core/notifications/notification-mute.reader.ts`:

```ts
export interface NotificationMuteReader {
  isMuted(userId: string, chatId: string, at: Date): Promise<boolean>;
}
```

- [ ] **Step 4: Add symbols, config, and error codes**

In `src/core/container/core.types.ts`, add:

```ts
  NotificationPublisher: Symbol.for('Core.NotificationPublisher'),
  NotificationSender: Symbol.for('Core.NotificationSender'),
  NotificationRecipientReader: Symbol.for('Core.NotificationRecipientReader'),
  NotificationMuteReader: Symbol.for('Core.NotificationMuteReader'),
```

In `src/core/config/app.config.ts`, add near `GroupConfig`:

```ts
export class NotificationConfig {
  readonly enabled: boolean;
  readonly encryptionKey: Buffer | null;
  readonly maxTargetsPerUser: number;
  readonly queueConcurrency: number;
  readonly maxAttempts: number;
  readonly backoffMs: number;

  constructor(
    enabled: boolean,
    encryptionKeyBase64Url: string | undefined,
    maxTargetsPerUser: number,
    queueConcurrency: number,
    maxAttempts: number,
    backoffMs: number,
  ) {
    if (!enabled) {
      this.enabled = false;
      this.encryptionKey = null;
    } else {
      if (encryptionKeyBase64Url === undefined) {
        throw new Error('Missing required environment variable: NOTIFICATION_TARGET_ENCRYPTION_KEY');
      }
      const key = Buffer.from(encryptionKeyBase64Url, 'base64url');
      if (key.length !== 32) {
        throw new Error('NOTIFICATION_TARGET_ENCRYPTION_KEY must be a base64url 32-byte value');
      }
      this.enabled = true;
      this.encryptionKey = key;
    }

    for (const [name, value] of [
      ['NOTIFICATION_MAX_TARGETS_PER_USER', maxTargetsPerUser],
      ['NOTIFICATION_QUEUE_CONCURRENCY', queueConcurrency],
      ['NOTIFICATION_MAX_ATTEMPTS', maxAttempts],
      ['NOTIFICATION_BACKOFF_MS', backoffMs],
    ] as const) {
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error(`${name} must be a positive integer`);
      }
    }

    this.maxTargetsPerUser = maxTargetsPerUser;
    this.queueConcurrency = queueConcurrency;
    this.maxAttempts = maxAttempts;
    this.backoffMs = backoffMs;
  }
}
```

Add `readonly notifications: NotificationConfig;` to `AppConfig` and initialize after `this.groups`:

```ts
    this.notifications = new NotificationConfig(
      env.readBoolean('NOTIFICATIONS_ENABLED', true),
      env.readOptional('NOTIFICATION_TARGET_ENCRYPTION_KEY'),
      env.readNumber('NOTIFICATION_MAX_TARGETS_PER_USER', 20),
      env.readNumber('NOTIFICATION_QUEUE_CONCURRENCY', 5),
      env.readNumber('NOTIFICATION_MAX_ATTEMPTS', 5),
      env.readNumber('NOTIFICATION_BACKOFF_MS', 1000),
    );
```

In `src/types/env.d.ts`, add the six notification variables as optional `string` entries.

In `src/core/errors/error-code.ts`, add:

```ts
  NOTIFICATION_TARGET_NOT_FOUND: 'NOTIFICATION_TARGET_NOT_FOUND',
  NOTIFICATION_TARGET_LIMIT_EXCEEDED: 'NOTIFICATION_TARGET_LIMIT_EXCEEDED',
```

In `src/core/errors/error-mapper.ts`, add to `STATUS_BY_DOMAIN_CODE`:

```ts
  [ErrorCode.NOTIFICATION_TARGET_NOT_FOUND]: 404,
  [ErrorCode.NOTIFICATION_TARGET_LIMIT_EXCEEDED]: 409,
```

- [ ] **Step 5: Implement schema, barrel export, and test cleanup**

`src/core/database/schema/notifications.schema.ts`:

```ts
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from '@/core/database/schema/auth.schema.js';

export const notificationTargets = pgTable(
  'notification_targets',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    handleCiphertext: text('handle_ciphertext').notNull(),
    handleIv: text('handle_iv').notNull(),
    handleAuthTag: text('handle_auth_tag').notNull(),
    handleHash: text('handle_hash').notNull(),
    handleHint: text('handle_hint').notNull(),
    label: text('label'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'notification_targets_platform_check',
      sql`${table.platform} in ('web', 'ios', 'android', 'custom')`,
    ),
    check('notification_targets_handle_hash_check', sql`char_length(${table.handleHash}) = 64`),
    check(
      'notification_targets_handle_hint_check',
      sql`char_length(${table.handleHint}) between 1 and 4`,
    ),
    check(
      'notification_targets_label_check',
      sql`${table.label} is null or char_length(${table.label}) between 1 and 120`,
    ),
    uniqueIndex('notification_targets_user_hash_active_unique')
      .on(table.userId, table.handleHash)
      .where(sql`${table.revokedAt} is null`),
    index('notification_targets_user_created_index').on(table.userId, table.createdAt.desc()),
  ],
);

export const notificationOutbox = pgTable(
  'notification_outbox',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    eventId: uuid('event_id').notNull(),
    targetId: uuid('target_id')
      .notNull()
      .references(() => notificationTargets.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'notification_outbox_type_check',
      sql`${table.type} in ('message_created', 'message_reply', 'mention_created')`,
    ),
    check(
      'notification_outbox_status_check',
      sql`${table.status} in ('pending', 'sent', 'failed', 'dead')`,
    ),
    check('notification_outbox_attempts_check', sql`${table.attempts} >= 0`),
    uniqueIndex('notification_outbox_event_user_type_unique').on(
      table.eventId,
      table.userId,
      table.type,
    ),
    index('notification_outbox_status_next_index').on(table.status, table.nextAttemptAt),
    index('notification_outbox_user_created_index').on(table.userId, table.createdAt.desc()),
  ],
);
```

Add `export * from '@/core/database/schema/notifications.schema.js';` to the schema barrel. Add `notification_outbox, notification_targets,` to the `TRUNCATE TABLE` list in `tests/helpers/test-app.ts`.

- [ ] **Step 6: Generate and review migration**

Run: `npm run db:generate`
Verify the generated SQL contains both tables with every named constraint and the partial unique index; do not edit an applied migration. Run `npm run db:migrate` locally and `npm run db:check`.

- [ ] **Step 7: Run focused verification and commit**

Run: `npx vitest run tests/unit/notifications && npm run typecheck`
Expected: PASS.

```bash
git add -f src/core/notifications src/core/database/schema/notifications.schema.ts \
  src/core/database/schema/index.ts src/core/container/core.types.ts \
  src/core/config/app.config.ts src/types/env.d.ts \
  src/core/errors/error-code.ts src/core/errors/error-mapper.ts \
  tests/helpers/test-app.ts tests/unit/notifications drizzle
git commit -m "feat(notifications): add core contracts, config, and schema"
```

---

### Task 2: Encrypted target registry persistence

**Files:**
- Create: `src/modules/notifications/notifications.types.ts`
- Create: `src/modules/notifications/logic/entities/notification-target-record.ts`
- Create: `src/modules/notifications/data/ports/notification-target.repository.ts`
- Create: `src/modules/notifications/data/notification-target-cipher.ts`
- Create: `src/modules/notifications/data/postgres-notification-target.repository.ts`
- Create: `src/modules/notifications/logic/notification-target.service.ts`
- Test: `tests/unit/notifications/notification-target-cipher.test.ts`
- Test: `tests/integration/notifications/notification-target-repository.test.ts`

**Interfaces:**
- Consumes: `notificationTargets` table, `CORE_TYPES.Db`, `CORE_TYPES.Config`.
- Produces: `NOTIFICATION_TYPES`; `NotificationTargetRecord`; `NotificationTargetRepository` with `create`, `listActive`, `listActiveByUsers`, `findActiveById`, `countActive`, `revoke`; `NotificationTargetCipher.encrypt/decrypt`; `NotificationTargetService.create/list/revoke`.

- [ ] **Step 1: Write failing cipher tests**

```ts
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';

const key = Buffer.alloc(32, 11);

describe('NotificationTargetCipher', () => {
  it('round-trips a handle with a fresh IV and a stable hash', () => {
    const cipher = new NotificationTargetCipher(key);
    const first = cipher.encrypt('handle-1234');
    const second = cipher.encrypt('handle-1234');

    expect(first.hash).toBe(second.hash);
    expect(first.iv).not.toBe(second.iv);
    expect(cipher.decrypt(first)).toBe('handle-1234');
    expect(first.hint).toBe('1234');
  });

  it('rejects a tampered auth tag', () => {
    const cipher = new NotificationTargetCipher(key);
    const sealed = cipher.encrypt('handle-1234');

    expect(() => cipher.decrypt({ ...sealed, authTag: randomBytes(16).toString('base64url') })).toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/notifications/notification-target-cipher.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement DI symbols, record, cipher, and repository port**

`src/modules/notifications/notifications.types.ts`:

```ts
export const NOTIFICATION_TYPES = {
  RequestScope: Symbol.for('Notifications.RequestScope'),
  NotificationTargetRepository: Symbol.for('Notifications.TargetRepository'),
  NotificationOutboxRepository: Symbol.for('Notifications.OutboxRepository'),
  NotificationDeliveryQueue: Symbol.for('Notifications.DeliveryQueue'),
  NotificationTargetCipher: Symbol.for('Notifications.TargetCipher'),
  NotificationSender: Symbol.for('Notifications.Sender'),
  NotificationTargetService: Symbol.for('Notifications.TargetService'),
  NotificationPublisherService: Symbol.for('Notifications.PublisherService'),
  NotificationDeliveryWorker: Symbol.for('Notifications.DeliveryWorker'),
  NotificationReconciler: Symbol.for('Notifications.Reconciler'),
  NotificationTargetController: Symbol.for('Notifications.TargetController'),
  NotificationsRouter: Symbol.for('Notifications.Router'),
} as const;
```

`src/modules/notifications/logic/entities/notification-target-record.ts`:

```ts
export class NotificationTargetRecord {
  constructor(
    readonly id: string,
    readonly userId: string,
    readonly platform: 'web' | 'ios' | 'android' | 'custom',
    readonly handleCiphertext: string,
    readonly handleIv: string,
    readonly handleAuthTag: string,
    readonly handleHash: string,
    readonly handleHint: string,
    readonly label: string | null,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {}
}
```

`src/modules/notifications/data/ports/notification-target.repository.ts`:

```ts
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';

export interface CreateNotificationTargetInput {
  id: string;
  userId: string;
  platform: 'web' | 'ios' | 'android' | 'custom';
  handleCiphertext: string;
  handleIv: string;
  handleAuthTag: string;
  handleHash: string;
  handleHint: string;
  label: string | null;
}

export interface NotificationTargetRepository {
  create(input: CreateNotificationTargetInput): Promise<NotificationTargetRecord>;
  listActive(userId: string): Promise<NotificationTargetRecord[]>;
  listActiveByUsers(userIds: readonly string[]): Promise<NotificationTargetRecord[]>;
  findActiveById(userId: string, id: string): Promise<NotificationTargetRecord | null>;
  countActive(userId: string): Promise<number>;
  revoke(userId: string, id: string, at: Date): Promise<boolean>;
}
```

`src/modules/notifications/data/notification-target-cipher.ts`:

```ts
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { injectable } from 'inversify';

export interface SealedHandle {
  ciphertext: string;
  iv: string;
  authTag: string;
  hash: string;
  hint: string;
}

@injectable()
export class NotificationTargetCipher {
  constructor(private readonly key: Buffer) {}

  encrypt(handle: string): SealedHandle {
    const iv = randomIv();
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(handle, 'utf8'), cipher.final()]);

    return {
      ciphertext: ciphertext.toString('base64url'),
      iv: iv.toString('base64url'),
      authTag: cipher.getAuthTag().toString('base64url'),
      hash: createHash('sha256').update(handle).digest('hex'),
      hint: handle.slice(-4),
    };
  }

  decrypt(input: SealedHandle): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(input.iv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(input.authTag, 'base64url'));

    return Buffer.concat([
      decipher.update(Buffer.from(input.ciphertext, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}

function randomIv(): Buffer {
  return randomBytes(12);
}
```

- [ ] **Step 4: Implement Drizzle repository**

```ts
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { PostgresErrorInspector } from '@/core/database/database.error-inspector.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { notificationTargets } from '@/core/database/schema/index.js';
import {
  PersistenceException,
  UniqueConstraintException,
} from '@/core/errors/repository.error.js';
import type {
  CreateNotificationTargetInput,
  NotificationTargetRepository,
} from '@/modules/notifications/data/ports/notification-target.repository.js';
import { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';

@injectable()
export class PostgresNotificationTargetRepository implements NotificationTargetRepository {
  private readonly inspector = new PostgresErrorInspector();

  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async create(input: CreateNotificationTargetInput): Promise<NotificationTargetRecord> {
    try {
      const [row] = await this.db
        .insert(notificationTargets)
        .values({ ...input, id: input.id })
        .returning();

      if (!row) {
        throw new PersistenceException('PostgreSQL did not return the created target');
      }

      return this.toRecord(row);
    } catch (error) {
      if (error instanceof PersistenceException) {
        throw error;
      }
      if (this.inspector.isUniqueViolation(error)) {
        throw new UniqueConstraintException(
          this.inspector.constraintName(error) ??
            'notification_targets_user_hash_active_unique',
          { cause: error },
        );
      }
      throw new PersistenceException('Failed to create notification target', { cause: error });
    }
  }

  async listActive(userId: string): Promise<NotificationTargetRecord[]> {
    const rows = await this.db
      .select()
      .from(notificationTargets)
      .where(and(eq(notificationTargets.userId, userId), isNull(notificationTargets.revokedAt)))
      .orderBy(desc(notificationTargets.createdAt));

    return rows.map((row) => this.toRecord(row));
  }

  async listActiveByUsers(userIds: readonly string[]): Promise<NotificationTargetRecord[]> {
    if (userIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select()
      .from(notificationTargets)
      .where(
        and(inArray(notificationTargets.userId, [...userIds]), isNull(notificationTargets.revokedAt)),
      );

    return rows.map((row) => this.toRecord(row));
  }

  async findActiveById(userId: string, id: string): Promise<NotificationTargetRecord | null> {
    const [row] = await this.db
      .select()
      .from(notificationTargets)
      .where(
        and(
          eq(notificationTargets.id, id),
          eq(notificationTargets.userId, userId),
          isNull(notificationTargets.revokedAt),
        ),
      )
      .limit(1);

    return row ? this.toRecord(row) : null;
  }

  async countActive(userId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(notificationTargets)
      .where(and(eq(notificationTargets.userId, userId), isNull(notificationTargets.revokedAt)));

    return row?.count ?? 0;
  }

  async revoke(userId: string, id: string, at: Date): Promise<boolean> {
    const rows = await this.db
      .update(notificationTargets)
      .set({ revokedAt: at, updatedAt: at })
      .where(
        and(
          eq(notificationTargets.id, id),
          eq(notificationTargets.userId, userId),
          isNull(notificationTargets.revokedAt),
        ),
      )
      .returning({ id: notificationTargets.id });

    return rows.length > 0;
  }

  private toRecord(row: typeof notificationTargets.$inferSelect): NotificationTargetRecord {
    return new NotificationTargetRecord(
      row.id,
      row.userId,
      row.platform as NotificationTargetRecord['platform'],
      row.handleCiphertext,
      row.handleIv,
      row.handleAuthTag,
      row.handleHash,
      row.handleHint,
      row.label,
      row.createdAt,
      row.updatedAt,
    );
  }
}
```

In tests, assert that re-registering the same active handle surfaces a conflict rather than a raw `pg` error.

- [ ] **Step 5: Implement target service**

```ts
import { inject, injectable } from 'inversify';
import { randomUUID } from 'node:crypto';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import type { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import type { NotificationTargetRepository } from '@/modules/notifications/data/ports/notification-target.repository.js';
import { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

class TargetLimitException extends DomainException {
  readonly code = ErrorCode.NOTIFICATION_TARGET_LIMIT_EXCEEDED;
}

class TargetNotFoundException extends DomainException {
  readonly code = ErrorCode.NOTIFICATION_TARGET_NOT_FOUND;
}

@injectable()
export class NotificationTargetService {
  constructor(
    @inject(NOTIFICATION_TYPES.NotificationTargetRepository)
    private readonly repository: NotificationTargetRepository,
    @inject(NOTIFICATION_TYPES.NotificationTargetCipher) private readonly cipher: NotificationTargetCipher,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async create(
    userId: string,
    input: { platform: NotificationTargetRecord['platform']; handle: string; label?: string },
  ): Promise<NotificationTargetRecord> {
    if ((await this.repository.countActive(userId)) >= this.config.notifications.maxTargetsPerUser) {
      throw new TargetLimitException('Notification target limit reached');
    }

    const sealed = this.cipher.encrypt(input.handle);

    return this.repository.create({
      id: randomUUID(),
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
      throw new TargetNotFoundException('Notification target not found');
    }
  }
}
```

- [ ] **Step 6: Write and run integration repository tests**

Create `tests/integration/notifications/notification-target-repository.test.ts` using `TestApp`. Verify: create/list active; `findActiveById` is caller-scoped; revoke is idempotent and hides from list; `countActive` only counts active rows; duplicate active handle throws `UniqueConstraintException`; raw handle appears in no returned field.

Run: `npx vitest run tests/integration/notifications/notification-target-repository.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/modules/notifications tests/unit/notifications tests/integration/notifications
git commit -m "feat(notifications): add encrypted target registry persistence"
```

---

### Task 3: Target REST surface and module skeleton

**Files:**
- Create: `src/modules/notifications/web/dto/notification.schemas.ts`
- Create: `src/modules/notifications/web/dto/notification.openapi.ts`
- Create: `src/modules/notifications/web/notification-target.controller.ts`
- Create: `src/modules/notifications/web/notifications.router.ts`
- Create: `src/modules/notifications/notifications.container.ts`
- Create: `src/modules/notifications/notifications.module.ts`
- Modify: `src/app/application.ts:20-98`
- Test: `tests/integration/notifications/notification-target-api.test.ts`

**Interfaces:**
- Consumes: `NotificationTargetService`, `ApiResponse`, `RequireBearerAuthMiddleware`, `RequireVerifiedEmailMiddleware`, `DocumentedRouter`.
- Produces: `POST/GET/DELETE /api/notifications/targets`, `NotificationsModule` mount path `/api/notifications`, `NotificationsContainer` with target bindings.

- [ ] **Step 1: Write failing API tests**

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from '../messages/messaging-api.fixture.js';

describe('notification target API', () => {
  let app: TestApp;
  let fixture: MessagingApiFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    fixture = new MessagingApiFixture(app);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    fixture.auth.emails.clear();
  });

  it('requires auth and verified email, then creates, lists, and revokes a target', async () => {
    const user = await fixture.verifiedUser('NotifyTarget');

    expect((await app.request.post('/api/notifications/targets')).status).toBe(401);

    const created = await app.request
      .post('/api/notifications/targets')
      .set(user.headers)
      .send({ platform: 'web', handle: 'endpoint-1234', label: 'laptop' });
    expect(created.status).toBe(201);
    expect(created.body.data).not.toHaveProperty('handle');
    expect(created.body.data.handleHint).toBe('1234');

    const targetId = created.body.data.id as string;
    const listed = await app.request
      .get('/api/notifications/targets')
      .set(user.headers);
    expect(listed.body.data).toHaveLength(1);

    const revoked = await app.request
      .delete(`/api/notifications/targets/${targetId}`)
      .set(user.headers);
    expect(revoked.status).toBe(204);

    const after = await app.request
      .get('/api/notifications/targets')
      .set(user.headers);
    expect(after.body.data).toHaveLength(0);
  });
});
```

Add tests for malformed handle/platform (400 `VALIDATION_ERROR`), another user’s target ID (404), and the configured active-target limit (409 `NOTIFICATION_TARGET_LIMIT_EXCEEDED`) in the same file.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/notifications/notification-target-api.test.ts`
Expected: FAIL — routes do not exist.

- [ ] **Step 3: Implement DTOs and OpenAPI contracts**

`src/modules/notifications/web/dto/notification.schemas.ts`:

```ts
import { z } from 'zod';

export const notificationPlatformSchema = z.enum(['web', 'ios', 'android', 'custom']);

export const createTargetSchema = z
  .object({
    platform: notificationPlatformSchema,
    handle: z.string().min(1).max(2048),
    label: z.string().min(1).max(120).optional(),
  })
  .strict();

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

`src/modules/notifications/web/dto/notification.openapi.ts`:

```ts
/// <reference types="zod-openapi" />
import { z } from 'zod';
import {
  apiErrorResponseSchema,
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
      400: { description: 'Invalid input', schema: apiErrorResponseSchema },
      409: conflictErrorResponse,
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
      404: { description: 'Target not found', schema: apiErrorResponseSchema },
    },
  },
} satisfies Record<string, RouteContract>;
```

- [ ] **Step 4: Implement controller and router**

`src/modules/notifications/web/notification-target.controller.ts`:

```ts
import type { Request, RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UnauthorizedException } from '@/core/errors/http.error.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type { NotificationTargetService } from '@/modules/notifications/logic/notification-target.service.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';
import {
  createTargetSchema,
  targetParamsSchema,
} from '@/modules/notifications/web/dto/notification.schemas.js';

@injectable()
export class NotificationTargetController {
  constructor(
    @inject(NOTIFICATION_TYPES.NotificationTargetService)
    private readonly targets: NotificationTargetService,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
  ) {}

  create: RequestHandler = async (req, res) => {
    const input = createTargetSchema.parse(req.body);
    const record = await this.targets.create(this.requireUser(req).id, input);

    this.response.created(res, this.present(record));
  };

  list: RequestHandler = async (req, res) => {
    const records = await this.targets.list(this.requireUser(req).id);

    this.response.list(res, records.map((record) => this.present(record)));
  };

  revoke: RequestHandler = async (req, res) => {
    const { targetId } = targetParamsSchema.parse(req.params);
    await this.targets.revoke(this.requireUser(req).id, targetId);

    this.response.noContent(res);
  };

  private present(record: NotificationTargetRecord) {
    return {
      id: record.id,
      platform: record.platform,
      handleHash: record.handleHash,
      handleHint: record.handleHint,
      label: record.label,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private requireUser(req: Request): Express.User {
    if (!(req.auth && req.isAuthenticated())) {
      throw new UnauthorizedException();
    }
    return req.user;
  }
}
```

`src/modules/notifications/web/notifications.router.ts` injects `RequestScopeMiddleware`, `OpenApiRegistry`, `RequireBearerAuthMiddleware`, and `RequireVerifiedEmailMiddleware`, builds `new DocumentedRouter(registry, '/api/notifications')`, calls `this.router.use(scope.handle)`, and registers the three routes with `requireAuth.handle`, `requireVerifiedEmail.handle`, and request-scoped controller resolution using `NOTIFICATION_TYPES.NotificationTargetController`.

- [ ] **Step 5: Implement container and module**

`src/modules/notifications/notifications.container.ts`:

```ts
import { Container } from 'inversify';
import { randomBytes } from 'node:crypto';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { RequestScopeMiddleware } from '@/core/http/middleware/request-scope.js';
import type { NotificationSender } from '@/core/notifications/notification-sender.js';
import { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import type { NotificationTargetRepository } from '@/modules/notifications/data/ports/notification-target.repository.js';
import { PostgresNotificationTargetRepository } from '@/modules/notifications/data/postgres-notification-target.repository.js';
import { NotificationTargetService } from '@/modules/notifications/logic/notification-target.service.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';
import { NotificationTargetController } from '@/modules/notifications/web/notification-target.controller.js';
import { NotificationsRouter } from '@/modules/notifications/web/notifications.router.js';

export class NotificationsContainer extends Container {
  constructor(private readonly root: Container) {
    super({ parent: root });
    const config = root.get<{ notifications: { encryptionKey: Buffer | null } }>(CORE_TYPES.Config);
    const key = config.notifications.encryptionKey ?? randomBytes(32);

    this.bind<RequestScopeMiddleware>(NOTIFICATION_TYPES.RequestScope).toConstantValue(
      new RequestScopeMiddleware(this),
    );
    this.bind<NotificationTargetCipher>(NOTIFICATION_TYPES.NotificationTargetCipher)
      .toConstantValue(new NotificationTargetCipher(key))
      .inSingletonScope();
    this.bind<NotificationTargetRepository>(NOTIFICATION_TYPES.NotificationTargetRepository)
      .to(PostgresNotificationTargetRepository)
      .inSingletonScope();
    this.bind<NotificationTargetService>(NOTIFICATION_TYPES.NotificationTargetService)
      .to(NotificationTargetService)
      .inSingletonScope();
    this.bind<NotificationTargetController>(NOTIFICATION_TYPES.NotificationTargetController).to(
      NotificationTargetController,
    );
    this.bind<NotificationsRouter>(NOTIFICATION_TYPES.NotificationsRouter)
      .to(NotificationsRouter)
      .inSingletonScope();
  }
}
```

Use the real `AppConfig` type rather than the inline structural type once imported. In Tests with `NOTIFICATIONS_ENABLED=false`, the random fallback key keeps route wiring valid while the publisher no-ops. `NotificationsModule` follows `MessagesModule`: `name = 'notifications'`, `mountPath = '/api/notifications'`, resolves the router in the constructor, and `dispose()` calls `this.container.unbindAll()`.

Add `new NotificationsModule(container)` after `MessagesModule` in `Application.modules`.

- [ ] **Step 6: Run API tests and commit**

Run: `npx vitest run tests/integration/notifications/notification-target-api.test.ts && npm run typecheck`
Expected: PASS.

```bash
git add src/modules/notifications src/app/application.ts tests/integration/notifications
git commit -m "feat(notifications): add target registry routes and module"
```

---

### Task 4: Cross-module readers and best-effort message hooks

**Files:**
- Modify: `src/modules/messages/logic/mention.service.ts:26-40`
- Modify: `src/modules/messages/logic/message.service.ts:80-121,145-214,340-375`
- Modify: `src/modules/messages/messages.container.ts:87-125`
- Modify: `src/modules/messages/messages.types.ts`
- Create: `src/core/notifications/noop-notification-publisher.ts`
- Create: `src/modules/messages/logic/notification-recipient.service.ts`
- Create: `src/modules/messages/logic/notification-mute.service.ts`
- Test: `tests/unit/notifications/notification-readers.test.ts`
- Test: `tests/integration/notifications/message-publish-hooks.test.ts`

**Interfaces:**
- Consumes: `ChatMemberRepository`, `MuteState`, `NotificationEvent`, `CORE_TYPES.NotificationPublisher`.
- Produces: `NotificationRecipientService`, `NotificationMuteService`, root-bound reader ports; `MentionService.sync` returns `string[]`; `NoopNotificationPublisher` root fallback; `MessageService` publishes all three event types.

- [ ] **Step 1: Write failing unit tests for readers**

```ts
import { describe, expect, it } from 'vitest';
import { NotificationMuteService } from '@/modules/messages/logic/notification-mute.service.js';
import { NotificationRecipientService } from '@/modules/messages/logic/notification-recipient.service.js';

const now = new Date('2026-11-24T10:00:00Z');

describe('notification readers', () => {
  it('lists active members only', async () => {
    const members = {
      listByChat: async () => [
        { userId: 'a', leftAt: null },
        { userId: 'b', leftAt: new Date('2026-11-01T00:00:00Z') },
      ],
    };
    const service = new NotificationRecipientService(members as never);

    expect(await service.listActiveUserIds('chat1')).toEqual(['a']);
  });

  it('uses MuteState for active and expired mutes', async () => {
    const members = {
      find: async (_chatId: string, userId: string) => ({
        userId,
        mutedAt: userId === 'permanent' ? now : userId === 'expired' ? new Date('2026-11-01T00:00:00Z') : null,
        mutedUntil:
          userId === 'permanent'
            ? null
            : userId === 'expired'
              ? new Date('2026-11-02T00:00:00Z')
              : null,
      }),
    };
    const service = new NotificationMuteService(members as never);

    expect(await service.isMuted('permanent', 'chat1', now)).toBe(true);
    expect(await service.isMuted('expired', 'chat1', now)).toBe(false);
    expect(await service.isMuted('clear', 'chat1', now)).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/notifications/notification-readers.test.ts`
Expected: FAIL — services do not exist.

- [ ] **Step 3: Implement reader services and root bindings**

`notification-recipient.service.ts`:

```ts
import { inject, injectable } from 'inversify';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import type { NotificationRecipientReader } from '@/core/notifications/notification-recipient.reader.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

@injectable()
export class NotificationRecipientService implements NotificationRecipientReader {
  constructor(
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
  ) {}

  async listActiveUserIds(chatId: string): Promise<string[]> {
    const members = await this.members.listByChat(chatId);

    return members.filter((member) => member.leftAt === null).map((member) => member.userId);
  }
}
```

`notification-mute.service.ts`:

```ts
import { inject, injectable } from 'inversify';
import type { NotificationMuteReader } from '@/core/notifications/notification-mute.reader.js';
import { MuteState } from '@/modules/messages/logic/entities/mute-state.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

@injectable()
export class NotificationMuteService implements NotificationMuteReader {
  constructor(
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
  ) {}

  async isMuted(userId: string, chatId: string, at: Date): Promise<boolean> {
    const member = await this.members.find(chatId, userId);

    return member ? MuteState.from(member, at).muted : false;
  }
}
```

In `MessagesContainer`, after the `MediaReferenceReader` root binding:

```ts
    this.root
      .bind<NotificationRecipientReader>(CORE_TYPES.NotificationRecipientReader)
      .toConstantValue(this.get<NotificationRecipientService>(MESSAGES_TYPES.NotificationRecipientReader));
    this.root
      .bind<NotificationMuteReader>(CORE_TYPES.NotificationMuteReader)
      .toConstantValue(this.get<NotificationMuteService>(MESSAGES_TYPES.NotificationMuteReader));

    if (!this.root.isBound(CORE_TYPES.NotificationPublisher)) {
      this.root
        .bind<NotificationPublisher>(CORE_TYPES.NotificationPublisher)
        .toConstantValue(new NoopNotificationPublisher());
    }
```

Add `NotificationRecipientReader` and `NotificationMuteReader` symbols to `MESSAGES_TYPES`. `NoopNotificationPublisher` lives in core:

```ts
import type { NotificationEvent } from '@/core/notifications/notification-event.js';
import type { NotificationPublisher } from '@/core/notifications/notification-publisher.js';

export class NoopNotificationPublisher implements NotificationPublisher {
  publish(_event: NotificationEvent): Promise<void> {
    return Promise.resolve();
  }
}
```

- [ ] **Step 4: Change mention sync to return IDs**

In `MentionService.sync`, change the signature to `Promise<string[]>` and return the targets:

```ts
  async sync(chatId: string, messageId: string, body: string): Promise<string[]> {
    const names = this.parser.parse(body);
    const [memberships, resolved] = await Promise.all([
      this.members.listByChat(chatId),
      Promise.all(names.map((name) => this.usernames.findByUsername(name))),
    ]);
    const memberIds = new Set(
      memberships.filter((member) => member.leftAt === null).map((member) => member.userId),
    );
    const targets = [...new Set(
      resolved.filter((id): id is string => id !== null && memberIds.has(id)),
    )];

    await this.repository.sync(chatId, messageId, targets, new Date());

    return targets;
  }
```

- [ ] **Step 5: Add best-effort publishing to `MessageService`**

Inject:

```ts
    @inject(CORE_TYPES.NotificationPublisher)
    private readonly notifications: NotificationPublisher,
```

Add a helper:

```ts
  private async publish(event: NotificationEvent): Promise<void> {
    try {
      await this.notifications.publish(event);
    } catch (error) {
      this.logger.warn(
        { err: error, chatId: event.chatId, messageId: event.messageId, type: event.type },
        'Failed to publish notification event',
      );
    }
  }
```

In `send`, `sendMedia`, `sendMediaFromUpload`, and `forward`, replace `await this.syncMentions(chatId, message);` with:

```ts
    const mentionedUserIds = await this.syncMentions(chatId, message);
    await this.publish({
      type: 'message_created',
      chatId,
      messageId: message.id,
      senderId: userId,
      occurredAt: new Date().toISOString(),
    });
    if (message.replyToMessageId !== null) {
      await this.publish({
        type: 'message_reply',
        chatId,
        messageId: message.id,
        senderId: userId,
        replyToMessageId: message.replyToMessageId,
        occurredAt: new Date().toISOString(),
      });
    }
    if (mentionedUserIds.length > 0) {
      await this.publish({
        type: 'mention_created',
        chatId,
        messageId: message.id,
        senderId: userId,
        mentionedUserIds,
        occurredAt: new Date().toISOString(),
      });
    }
```

Change `syncMentions` to return `Promise<string[]>`: return `[]` for non-text messages, return `await this.mentions.sync(...)` in the `try`, and return `[]` in the `catch`.

- [ ] **Step 6: Write failing integration test for the failure invariant**

In `tests/integration/notifications/message-publish-hooks.test.ts`, create two verified users and a direct chat, then bind a throwing publisher before sending:

```ts
app.container.rebind<NotificationPublisher>(CORE_TYPES.NotificationPublisher).toConstantValue({
  publish: async () => {
    throw new Error('publisher down');
  },
});

const response = await app.request
  .post(`/api/chats/${chatId}/messages`)
  .set(sender.headers)
  .send({ body: 'hello' });

expect(response.status).toBe(201);
expect(response.body.data.body).toBe('hello');
expect(await app.db.select().from(messages).where(eq(messages.id, response.body.data.id))).toHaveLength(1);
```

Add a second test that binds a capturing publisher and asserts `message_created`, `message_reply`, and `mention_created` events for a message containing `@bob` and `replyToMessageId`.

- [ ] **Step 7: Run tests and commit**

Run: `npx vitest run tests/unit/notifications/notification-readers.test.ts tests/integration/notifications/message-publish-hooks.test.ts`
Expected: PASS.

```bash
git add src/core/notifications/noop-notification-publisher.ts src/modules/messages tests/unit/notifications tests/integration/notifications
git commit -m "feat(notifications): hook best-effort message events"
```

---

### Task 5: Durable outbox and fan-out publisher

**Files:**
- Create: `src/modules/notifications/logic/entities/notification-outbox-record.ts`
- Create: `src/modules/notifications/data/ports/notification-outbox.repository.ts`
- Create: `src/modules/notifications/data/postgres-notification-outbox.repository.ts`
- Create: `src/modules/notifications/data/notification-delivery.queue.ts`
- Create: `src/modules/notifications/logic/notification-publisher.service.ts`
- Modify: `src/modules/notifications/notifications.container.ts`
- Test: `tests/unit/notifications/notification-publisher.service.test.ts`
- Test: `tests/integration/notifications/notification-outbox.test.ts`

**Interfaces:**
- Consumes: `NotificationRecipientReader`, `NotificationMuteReader`, `NotificationTargetRepository`, `CORE_TYPES.RedisClient`.
- Produces: `NotificationOutboxRecord`; `NotificationOutboxRepository` with `nextEventId`, `createMany`, `findById`, `findPending`, `markSent`, `markFailed`, `markDead`; `NotificationDeliveryQueue.enqueue`; `NotificationPublisherService.publish`; root publisher rebound to the real service.

- [ ] **Step 1: Write failing fan-out tests**

```ts
import { describe, expect, it, vi } from 'vitest';
import { NotificationPublisherService } from '@/modules/notifications/logic/notification-publisher.service.js';

const ids = {
  chatId: '019a0000-0000-7000-8000-000000000001',
  messageId: '019a0000-0000-7000-8000-000000000002',
  senderId: '019a0000-0000-7000-8000-000000000003',
};
const at = new Date('2026-11-24T10:00:00Z').toISOString();

function setup() {
  const recipients = { listActiveUserIds: vi.fn(async () => ['sender', 'alice', 'bob']) };
  const mute = { isMuted: vi.fn(async (userId: string) => userId === 'bob') };
  const targets = {
    listActiveByUsers: vi.fn(async (userIds: readonly string[]) =>
      userIds.map((userId) => ({
        id: `target-${userId}`,
        userId,
        platform: 'web' as const,
        handleCiphertext: 'cipher',
        handleIv: 'iv',
        handleAuthTag: 'tag',
        handleHash: `hash-${userId}`,
        handleHint: '1234',
        label: null,
        createdAt: at,
        updatedAt: at,
      })),
    ),
  };
  const outbox = {
    nextEventId: vi.fn(async () => 'event1'),
    createMany: vi.fn(async () => [
      { id: 'row1' },
      { id: 'row2' },
    ] as never[]),
  };
  const queue = { enqueue: vi.fn(async () => undefined) };
  const logger = { warn: vi.fn() };
  const service = new NotificationPublisherService(
    recipients as never,
    mute as never,
    targets as never,
    outbox as never,
    queue as never,
    logger as never,
  );

  return { service, recipients, mute, targets, outbox, queue };
}

describe('NotificationPublisherService', () => {
  it('fans out message events to unmuted non-sender targets', async () => {
    const { service, outbox, queue } = setup();

    await service.publish({ type: 'message_created', ...ids, occurredAt: at });

    expect(outbox.createMany).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ userId: 'alice', targetId: 'target-alice' })]),
    );
    const rows = outbox.createMany.mock.calls[0]?.[0] as { userId: string }[];
    expect(rows.map((row) => row.userId)).not.toContain('sender');
    expect(rows.map((row) => row.userId)).not.toContain('bob');
    expect(queue.enqueue).toHaveBeenCalledWith('row1');
    expect(queue.enqueue).toHaveBeenCalledWith('row2');
  });

  it('uses only mentioned users for mention events', async () => {
    const { service, outbox, mute } = setup();
    mute.isMuted.mockResolvedValue(false);

    await service.publish({
      type: 'mention_created',
      ...ids,
      mentionedUserIds: ['bob', 'sender'],
      occurredAt: at,
    });

    const rows = outbox.createMany.mock.calls[0]?.[0] as { userId: string }[];
    expect(rows.map((row) => row.userId)).toEqual(['bob']);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/notifications/notification-publisher.service.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement outbox entities, ports, and repository**

`notification-outbox-record.ts`:

```ts
import type { NotificationEventType } from '@/core/notifications/notification-event.js';

export type NotificationOutboxStatus = 'pending' | 'sent' | 'failed' | 'dead';

export class NotificationOutboxRecord {
  constructor(
    readonly id: string,
    readonly eventId: string,
    readonly targetId: string,
    readonly userId: string,
    readonly type: NotificationEventType,
    readonly payload: Record<string, unknown>,
    readonly status: NotificationOutboxStatus,
    readonly attempts: number,
    readonly lastError: string | null,
    readonly nextAttemptAt: Date,
    readonly sentAt: Date | null,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {}
}
```

`notification-outbox.repository.ts` port includes:

```ts
export interface CreateOutboxRow {
  id: string;
  eventId: string;
  targetId: string;
  userId: string;
  type: NotificationEventType;
  payload: Record<string, unknown>;
}

export interface NotificationOutboxRepository {
  nextEventId(): Promise<string>;
  createMany(rows: readonly CreateOutboxRow[]): Promise<NotificationOutboxRecord[]>;
  findById(id: string): Promise<NotificationOutboxRecord | null>;
  findPending(limit: number): Promise<NotificationOutboxRecord[]>;
  markSent(id: string, at: Date): Promise<void>;
  markFailed(id: string, attempts: number, nextAttemptAt: Date, error: string, at: Date): Promise<void>;
  markDead(id: string, attempts: number, error: string, at: Date): Promise<void>;
}
```

`postgres-notification-outbox.repository.ts` uses Drizzle `onConflictDoNothing({ target: [table.eventId, table.userId, table.type] })`, `select(sql`uuidv7() AS id`)` for `nextEventId`, and returns only inserted rows via `.returning()`. `findPending` filters `status = 'pending'` and `nextAttemptAt <= now`. Each status method updates `updated_at` with the supplied `at`. Map rows through a private `toRecord`.

- [ ] **Step 4: Implement queue wrapper and publisher**

`notification-delivery.queue.ts`:

```ts
import { Queue } from 'bullmq';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { RedisClient } from '@/types/redis.js';

const QUEUE_NAME = 'notification-delivery';

@injectable()
export class NotificationDeliveryQueue {
  private queue: Queue<{ outboxId: string }> | null = null;

  constructor(@inject(CORE_TYPES.RedisClient) private readonly redis: RedisClient) {}

  private client(): Queue<{ outboxId: string }> {
    this.queue ??= new Queue<{ outboxId: string }>(QUEUE_NAME, { connection: this.redis });
    return this.queue;
  }

  async enqueue(outboxId: string): Promise<void> {
    await this.client().add('deliver', { outboxId }, { jobId: outboxId });
  }

  async close(): Promise<void> {
    await this.queue?.close();
    this.queue = null;
  }
}
```

`notification-publisher.service.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type {
  NotificationEvent,
  NotificationEventType,
} from '@/core/notifications/notification-event.js';
import type { NotificationPublisher } from '@/core/notifications/notification-publisher.js';
import type { NotificationMuteReader } from '@/core/notifications/notification-mute.reader.js';
import type { NotificationRecipientReader } from '@/core/notifications/notification-recipient.reader.js';
import type { NotificationOutboxRepository } from '@/modules/notifications/data/ports/notification-outbox.repository.js';
import type { CreateOutboxRow } from '@/modules/notifications/data/ports/notification-outbox.repository.js';
import type { NotificationTargetRepository } from '@/modules/notifications/data/ports/notification-target.repository.js';
import type { NotificationDeliveryQueue } from '@/modules/notifications/data/notification-delivery.queue.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

@injectable()
export class NotificationPublisherService implements NotificationPublisher {
  constructor(
    @inject(CORE_TYPES.NotificationRecipientReader)
    private readonly recipients: NotificationRecipientReader,
    @inject(CORE_TYPES.NotificationMuteReader) private readonly mute: NotificationMuteReader,
    @inject(NOTIFICATION_TYPES.NotificationTargetRepository)
    private readonly targets: NotificationTargetRepository,
    @inject(NOTIFICATION_TYPES.NotificationOutboxRepository)
    private readonly outbox: NotificationOutboxRepository,
    @inject(NOTIFICATION_TYPES.NotificationDeliveryQueue) private readonly queue: NotificationDeliveryQueue,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
  ) {}

  async publish(event: NotificationEvent): Promise<void> {
    const at = new Date(event.occurredAt);
    const candidates = await this.resolveCandidates(event);
    const unmuted: string[] = [];

    for (const userId of candidates) {
      if (!(await this.mute.isMuted(userId, event.chatId, at))) {
        unmuted.push(userId);
      }
    }

    const targets = await this.targets.listActiveByUsers(unmuted);
    const eventId = await this.outbox.nextEventId();
    const rows: CreateOutboxRow[] = targets.map((target) => ({
      id: randomUUID(),
      eventId,
      targetId: target.id,
      userId: target.userId,
      type: event.type,
      payload: {
        chatId: event.chatId,
        messageId: event.messageId,
        senderId: event.senderId,
        occurredAt: event.occurredAt,
        ...(event.type === 'message_reply' ? { replyToMessageId: event.replyToMessageId } : {}),
        ...(event.type === 'mention_created' ? { mentionedUserId: target.userId } : {}),
      },
    }));

    const inserted = await this.outbox.createMany(rows);

    for (const row of inserted) {
      try {
        await this.queue.enqueue(row.id);
      } catch (error) {
        this.logger.warn({ err: error, outboxId: row.id }, 'Notification enqueue failed');
      }
    }
  }

  private async resolveCandidates(event: NotificationEvent): Promise<string[]> {
    const active = await this.recipients.listActiveUserIds(event.chatId);
    if (event.type === 'mention_created') {
      return event.mentionedUserIds.filter(
        (userId) => active.includes(userId) && userId !== event.senderId,
      );
    }
    return active.filter((userId) => userId !== event.senderId);
  }
}
```

- [ ] **Step 5: Bind and rebind the real publisher**

In `NotificationsContainer`, add bindings for `NotificationOutboxRepository`, `NotificationDeliveryQueue`, and `NotificationPublisherService`, then replace the fallback root binding:

```ts
    if (this.root.isBound(CORE_TYPES.NotificationPublisher)) {
      this.root.unbind(CORE_TYPES.NotificationPublisher);
    }
    this.root
      .bind<NotificationPublisher>(CORE_TYPES.NotificationPublisher)
      .toConstantValue(this.get<NotificationPublisherService>(NOTIFICATION_TYPES.PublisherService));
```

- [ ] **Step 6: Write integration outbox tests**

Create `tests/integration/notifications/notification-outbox.test.ts`. With two verified users, a direct chat, and one registered target each:
- send a message and assert one outbox row per non-sender target with `type='message_created'`;
- send a reply with a mention and assert both `message_reply` and `mention_created` rows for the mentioned user;
- mute the recipient before sending and assert no row is created;
- send the same event twice and assert exactly one row due to the unique index;
- assert `payload` has no `body`, `preview`, `key`, or `ciphertext` keys.

Run: `npx vitest run tests/integration/notifications/notification-outbox.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/modules/notifications tests/unit/notifications tests/integration/notifications
git commit -m "feat(notifications): add durable outbox and fan-out publisher"
```

---

### Task 6: Delivery worker, fake sender, and startup reconciliation

**Files:**
- Create: `src/modules/notifications/data/logging-notification-sender.ts`
- Create: `src/modules/notifications/logic/notification-delivery.worker.ts`
- Create: `src/modules/notifications/logic/notification-reconciler.service.ts`
- Modify: `src/modules/notifications/notifications.container.ts`
- Modify: `src/modules/notifications/notifications.module.ts`
- Test: `tests/unit/notifications/notification-delivery.worker.test.ts`
- Test: `tests/unit/notifications/notification-reconciler.test.ts`

**Interfaces:**
- Consumes: outbox repository, target repository, `NotificationTargetCipher`, `NotificationMuteReader`, `NotificationSender`, `NotificationDeliveryQueue`, `AppConfig`.
- Produces: `LoggingNotificationSender`; `NotificationDeliveryWorker.start/process/close`; `NotificationReconciler.requeuePending`; module starts/stops both.

- [ ] **Step 1: Write failing worker tests**

```ts
import { describe, expect, it, vi } from 'vitest';
import { NotificationDeliveryWorker } from '@/modules/notifications/logic/notification-delivery.worker.js';

const row = {
  id: 'row1',
  eventId: 'event1',
  targetId: 'target1',
  userId: 'alice',
  type: 'message_created',
  payload: {
    chatId: 'chat1',
    messageId: 'msg1',
    senderId: 'bob',
    occurredAt: '2026-11-24T10:00:00.000Z',
  },
};

function setup(overrides: Record<string, unknown> = {}) {
  const outbox = {
    findById: vi.fn(async () => row),
    markSent: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    markDead: vi.fn(async () => undefined),
  };
  const targets = {
    findActiveById: vi.fn(async () => ({
      id: 'target1',
      userId: 'alice',
      platform: 'web',
      handleCiphertext: 'cipher',
      handleIv: 'iv',
      handleAuthTag: 'tag',
      handleHash: 'a'.repeat(64),
      handleHint: '1234',
      label: null,
    })),
  };
  const cipher = { decrypt: vi.fn(() => 'endpoint-1234') };
  const mute = { isMuted: vi.fn(async () => false) };
  const sender = { send: vi.fn(async () => undefined) };
  const logger = { error: vi.fn(), warn: vi.fn() };
  const config = { maxAttempts: 3, backoffMs: 1000 };
  const worker = new NotificationDeliveryWorker(
    outbox as never,
    targets as never,
    cipher as never,
    mute as never,
    sender as never,
    logger as never,
    config as never,
    overrides as never,
  );

  return { worker, outbox, targets, mute, sender, logger };
}

describe('NotificationDeliveryWorker', () => {
  it('delivers and marks sent', async () => {
    const { worker, outbox, sender } = setup();

    await worker.process({ id: 'job1', data: { outboxId: 'row1' } } as never);

    expect(sender.send).toHaveBeenCalledWith(expect.objectContaining({ targetId: 'target1' }));
    expect(outbox.markSent).toHaveBeenCalledWith('row1', expect.any(Date));
  });

  it('suppresses delivery when the recipient muted after publish', async () => {
    const { worker, mute, sender, outbox } = setup();
    mute.isMuted.mockResolvedValue(true);

    await worker.process({ id: 'job1', data: { outboxId: 'row1' } } as never);

    expect(sender.send).not.toHaveBeenCalled();
    expect(outbox.markSent).toHaveBeenCalled();
  });

  it('retries then dead-letters provider failures', async () => {
    const { worker, sender, outbox } = setup();
    sender.send.mockRejectedValue(new Error('provider down'));

    await worker.process({ id: 'job1', data: { outboxId: 'row1' }, attemptsMade: 1 } as never);
    expect(outbox.markFailed).toHaveBeenCalledWith('row1', 2, expect.any(Date), 'provider down', expect.any(Date));

    await worker.process({ id: 'job2', data: { outboxId: 'row1' }, attemptsMade: 2 } as never);
    expect(outbox.markDead).toHaveBeenCalledWith('row1', 3, 'provider down', expect.any(Date));
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/notifications/notification-delivery.worker.test.ts`
Expected: FAIL — worker does not exist.

- [ ] **Step 3: Implement fake sender, worker, and reconciler**

`logging-notification-sender.ts`:

```ts
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { NotificationDelivery, NotificationSender } from '@/core/notifications/notification-sender.js';

@injectable()
export class LoggingNotificationSender implements NotificationSender {
  constructor(@inject(CORE_TYPES.Logger) private readonly logger: Logger) {}

  send(input: NotificationDelivery): Promise<void> {
    this.logger.debug(
      {
        deliveryId: input.deliveryId,
        targetId: input.targetId,
        platform: input.platform,
        handleHash: input.handleHash,
        type: input.type,
      },
      'Notification dispatched by logging sender',
    );

    return Promise.resolve();
  }
}
```

`notification-delivery.worker.ts`:

```ts
import { type Job, Worker } from 'bullmq';
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { NotificationMuteReader } from '@/core/notifications/notification-mute.reader.js';
import type { NotificationSender } from '@/core/notifications/notification-sender.js';
import type { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import type { NotificationOutboxRepository } from '@/modules/notifications/data/ports/notification-outbox.repository.js';
import type { NotificationTargetRepository } from '@/modules/notifications/data/ports/notification-target.repository.js';
import type { RedisClient } from '@/types/redis.js';

@injectable()
export class NotificationDeliveryWorker {
  private worker: Worker<{ outboxId: string }> | null = null;

  constructor(
    @inject(NOTIFICATION_TYPES.NotificationOutboxRepository)
    private readonly outbox: NotificationOutboxRepository,
    @inject(NOTIFICATION_TYPES.NotificationTargetRepository)
    private readonly targets: NotificationTargetRepository,
    @inject(NOTIFICATION_TYPES.NotificationTargetCipher) private readonly cipher: NotificationTargetCipher,
    @inject(CORE_TYPES.NotificationMuteReader) private readonly mute: NotificationMuteReader,
    @inject(CORE_TYPES.NotificationSender) private readonly sender: NotificationSender,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
    @inject(CORE_TYPES.RedisClient) private readonly redis: RedisClient,
  ) {}

  async start(): Promise<void> {
    if (this.worker !== null) {
      return;
    }
    this.worker = new Worker<{ outboxId: string }>(
      'notification-delivery',
      (job) => this.process(job),
      { connection: this.redis, concurrency: this.config.notifications.queueConcurrency },
    );
    this.worker.on('error', (error: Error) => {
      this.logger.error({ err: error }, 'Notification delivery worker error');
    });
  }

  async process(job: Job<{ outboxId: string }>): Promise<void> {
    const { outboxId } = job.data;
    const row = await this.outbox.findById(outboxId);
    if (!row) {
      return;
    }

    const target = await this.targets.findActiveById(row.userId, row.targetId);
    if (!target || (await this.mute.isMuted(row.userId, String(row.payload.chatId), new Date()))) {
      await this.outbox.markSent(row.id, new Date());
      return;
    }

    try {
      await this.sender.send({
        deliveryId: row.id,
        targetId: target.id,
        platform: target.platform,
        handleHash: target.handleHash,
        handle: this.cipher.decrypt(target),
        type: row.type,
        chatId: String(row.payload.chatId),
        messageId: String(row.payload.messageId),
        senderId: String(row.payload.senderId),
        mentionedUserId:
          row.type === 'mention_created' ? String(row.payload.mentionedUserId) : null,
        occurredAt: String(row.payload.occurredAt),
      });
      await this.outbox.markSent(row.id, new Date());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown sender failure';
      const attempts = job.attemptsMade + 1;
      if (attempts >= this.config.notifications.maxAttempts) {
        await this.outbox.markDead(row.id, attempts, message, new Date());
      } else {
        await this.outbox.markFailed(
          row.id,
          attempts,
          new Date(Date.now() + this.config.notifications.backoffMs * 2 ** (attempts - 1)),
          message,
          new Date(),
        );
        throw error;
      }
    }
  }

  async close(): Promise<void> {
    await this.worker?.close();
    this.worker = null;
  }
}
```

Add the `NOTIFICATION_TYPES` import. `NotificationTargetRecord` contains every `SealedHandle` field, so `this.cipher.decrypt(target)` type-checks without changing the cipher signature.

`notification-reconciler.service.ts`:

```ts
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { Logger } from 'pino';
import type { NotificationOutboxRepository } from '@/modules/notifications/data/ports/notification-outbox.repository.js';
import type { NotificationDeliveryQueue } from '@/modules/notifications/data/notification-delivery.queue.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

const BATCH_SIZE = 500;

@injectable()
export class NotificationReconciler {
  constructor(
    @inject(NOTIFICATION_TYPES.NotificationOutboxRepository)
    private readonly outbox: NotificationOutboxRepository,
    @inject(NOTIFICATION_TYPES.NotificationDeliveryQueue) private readonly queue: NotificationDeliveryQueue,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
  ) {}

  async requeuePending(): Promise<number> {
    const rows = await this.outbox.findPending(BATCH_SIZE);

    for (const row of rows) {
      try {
        await this.queue.enqueue(row.id);
      } catch (error) {
        this.logger.warn({ err: error, outboxId: row.id }, 'Notification reconciliation enqueue failed');
      }
    }

    return rows.length;
  }
}
```

- [ ] **Step 4: Write and run reconciler tests**

```ts
import { describe, expect, it, vi } from 'vitest';
import { NotificationReconciler } from '@/modules/notifications/logic/notification-reconciler.service.js';

describe('NotificationReconciler', () => {
  it('re-enqueues pending rows with their stable outbox id', async () => {
    const outbox = { findPending: vi.fn(async () => [{ id: 'row1' }, { id: 'row2' }]) };
    const queue = { enqueue: vi.fn(async () => undefined) };
    const logger = { warn: vi.fn() };
    const reconciler = new NotificationReconciler(outbox as never, queue as never, logger as never);

    expect(await reconciler.requeuePending()).toBe(2);
    expect(queue.enqueue).toHaveBeenCalledWith('row1');
    expect(queue.enqueue).toHaveBeenCalledWith('row2');
  });
});
```

Run: `npx vitest run tests/unit/notifications/notification-delivery.worker.test.ts tests/unit/notifications/notification-reconciler.test.ts`
Expected: PASS.

- [ ] **Step 5: Bind sender/worker/reconciler and wire module lifecycle**

In `NotificationsContainer`, add bindings for `CORE_TYPES.NotificationSender` → `LoggingNotificationSender`, `NOTIFICATION_TYPES.NotificationDeliveryWorker`, and `NOTIFICATION_TYPES.NotificationReconciler`.

In `NotificationsModule.configure()`:

```ts
    await this.container.get<NotificationReconciler>(NOTIFICATION_TYPES.NotificationReconciler).requeuePending();
    await this.container.get<NotificationDeliveryWorker>(NOTIFICATION_TYPES.NotificationDeliveryWorker).start();
```

In `dispose()`, close the worker and queue before `unbindAll()`.

- [ ] **Step 6: Add redaction assertion**

In `tests/unit/notifications/notification-delivery.worker.test.ts`, capture the pino debug payload from `LoggingNotificationSender` and assert the serialized JSON contains `handleHash` and `deliveryId` but not `endpoint-1234` or any message body. Run the unit suite again. Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/modules/notifications tests/unit/notifications
git commit -m "feat(notifications): add delivery worker and reconciliation"
```

---

### Task 7: Documentation and final verification

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Verify: generated migration, OpenAPI document, test database cleanup.

**Interfaces:**
- Consumes: all previous tasks.
- Produces: documented setup and runtime behavior; verified working tree.

- [ ] **Step 1: Add environment documentation**

Append to `.env.example` with placeholder values only:

```dotenv
NOTIFICATIONS_ENABLED=true
NOTIFICATION_TARGET_ENCRYPTION_KEY=replace-with-base64url-32-byte-key
NOTIFICATION_MAX_TARGETS_PER_USER=20
NOTIFICATION_QUEUE_CONCURRENCY=5
NOTIFICATION_MAX_ATTEMPTS=5
NOTIFICATION_BACKOFF_MS=1000
```

- [ ] **Step 2: Document API and behavior in README**

Add a Notifications section that states:
- target routes and the exact request/response shape;
- event types and that payloads contain IDs only;
- mute is checked at publish and delivery;
- outbox status lifecycle and startup reconciliation;
- the sender port is a fake/logging adapter and no provider is configured;
- all configuration variables and the base64url 32-byte key requirement;
- secret chats and voice calls do not emit notifications in this phase.

- [ ] **Step 3: Verify OpenAPI registration**

Run: `DOCS_ENABLED=true npm run dev` in the background, then request `GET /api/openapi.json` and confirm `notifications.createTarget`, `notifications.listTargets`, and `notifications.revokeTarget` appear exactly once, and the new error codes appear in components. Stop the API process afterwards.

- [ ] **Step 4: Full verification**

Run: `npm run verify && npm run db:check`
Expected: PASS with no schema drift.

- [ ] **Step 5: Smoke test and cleanup**

With temporary verified users, register a target, send a message and a mention, observe fake-sender log lines containing hashed target IDs, revoke the target, and confirm a muted recipient produces no delivery log. Remove temporary users and stop all processes started for the smoke test.

- [ ] **Step 6: Commit and stop**

```bash
git add .env.example README.md
git commit -m "docs(notifications): document targets, events, and configuration"
```

**Stop. Do not implement another roadmap phase and do not push without explicit instruction.**

## Self-Review Checklist

- [ ] Every spec section maps to Task 1 (contracts/config/schema), 2–3 (targets/API), 4 (producers/readers), 5 (outbox/publisher), 6 (worker/reconciliation), or 7 (docs/verification).
- [ ] No `TBD`, `TODO`, “similar to Task N”, or unspecified placeholder remains.
- [ ] `NotificationEvent`, `NotificationPublisher`, `NotificationSender`, reader ports, and repository method names are identical in every task that uses them.
- [ ] Each Review Focus line has a named test in Tasks 2, 4, 5, or 6.
- [ ] Final verification and cleanup are recorded before the handoff.
