# Design — notifications foundation

Status: written after section-by-section approval on 2026-11-24; awaiting written-spec review.

## 1. Context and intent

Phase 5 of the roadmap is “Notifications”. Earlier phases already deliver the inputs this
foundation needs: cloud message send/edit/reply/forward, `@username` mentions with an inbox,
read receipts, and caller-scoped per-chat mute state (`muted_at`/`muted_until` on
`chat_members`). BullMQ cleanup workers already establish the queue lifecycle pattern.

This phase builds the reusable server-side notification foundation only. It does not choose a
push provider and does not add a client UI. Success means:

- a typed event catalogue can describe message, reply, and mention events without exposing
  message bodies or E2EE material;
- a user can register, list, and revoke opaque notification targets through documented,
  authenticated REST endpoints;
- each event is fanned out to eligible recipients into a durable outbox with idempotency,
  attempts, and status;
- a BullMQ worker delivers outbox rows through a provider-agnostic sender port, using a
  fake/logging adapter in this phase;
- existing per-chat mute settings suppress delivery, including at delivery time;
- a notification failure never fails the message send that triggered it;
- no existing auth, E2EE, privacy, media, error-code, or messaging invariant regresses.

## 2. Goals

- Add core ports and event contracts for notification publishing and sending.
- Add a dedicated `notifications` module with its own child container, router, repositories,
  services, and in-process delivery worker.
- Add `notification_targets` and `notification_outbox` tables with a reviewed Drizzle
  migration, exported from the schema barrel.
- Hook best-effort publishing into `MessageService` after cloud messages and mention sync.
- Resolve recipients and mute state through narrow core ports implemented by the messages
  module, preserving the rule that modules depend only on `core`.
- Add configuration, error codes, OpenAPI components, README and `.env.example` documentation.
- Cover encryption, fan-out, idempotency, queue behavior, privacy, and HTTP behavior with unit
  and integration tests.

## 3. Confirmed decisions

1. **Provider port only.** Define a core `NotificationSender` port and bind a fake/logging
   adapter. Do not add Web Push, FCM, APNs, or any provider SDK in this phase.
2. **Persisted outbox.** Store one outbox row per recipient/event with status, attempts, and
   timestamps. BullMQ jobs reference outbox rows; the rows are the source of truth.
3. **Initial events:** `message_created`, `message_reply`, `mention_created`. Voice-call,
   group-admin, invite, pin, and forward events are not wired now.
4. **New target registry.** Authenticated REST endpoints register, list, and revoke opaque
   targets. Handles are encrypted reversibly for delivery and hashed for dedupe; the raw
   handle is never logged or returned.
5. **Reuse mute only.** Delivery checks the existing `MuteState` projection. No new preference
   table, global switch, or per-event preference is added.
6. **Separate module, core ports.** The notifications module implements core publisher/sender
   ports. The messages module implements core recipient/mute reader ports. Neither module
   imports the other’s internals.
7. **Best-effort producers.** `MessageService` catches publisher failures and logs them; the
   stored message is never rolled back because notification dispatch failed.
8. **IDs only in payloads.** Outbox payloads contain chat, message, sender, target, and optional
   mentioned-user identifiers. They never contain message bodies, previews, keys, or E2EE
   descriptors.
9. **Explicit configuration.** All values are read through `AppConfig`/`EnvironmentReader`.
   No other file reads `process.env`.

## 4. Non-goals

- Presence tracking, online/last-seen state, or presence-driven delivery.
- Unread counts per chat/group/channel, mark-read endpoints, or badge aggregation.
- Notification preview toggles or per-event/global notification preferences beyond mute.
- Group/channel invites, role changes, pins, forwards, auth events, or missed-call events.
- Web Push/VAPID, FCM, APNs, provider SDKs, or real device delivery verification.
- Client UI, browser tabs, service workers, or push subscription flows.
- Voice calls, call signaling, TURN credentials, or any Phase 4 behavior.
- Encryption-key rotation, target handle migration, or outbox archival tooling.
- New message body fields, message edits to notification payloads, or body previews.

## 5. Architecture overview

```text
Message send / reply / mention sync
  -> MessageService
       -> CORE_TYPES.NotificationPublisher.publish(event)   [best effort, try/catch]
            -> NotificationPublisherService
                 -> validate event with shared Zod schema
                 -> NotificationRecipientReader.listActiveUserIds(chatId)
                 -> NotificationMuteReader.isMuted(userId, chatId, now)
                 -> NotificationOutboxRepository.createMany(rows)
                 -> Queue.add(jobId = outboxId)

NotificationsModule startup
  -> NotificationReconciler.requeuePending()
       -> Queue.add(jobId = outboxId) for pending rows (BullMQ dedupes)

Worker
  -> NotificationDeliveryWorker.process(job)
       -> load outbox row + target
       -> recheck target active and mute state
       -> decrypt target handle in memory
       -> CORE_TYPES.NotificationSender.send(delivery)
       -> mark sent | failed | dead with attempts and last error
```

Core symbols added to `CORE_TYPES`:

- `NotificationPublisher`
- `NotificationSender`
- `NotificationRecipientReader`
- `NotificationMuteReader`

The messages module binds implementations of the two reader ports to the root container,
following the existing `UserBlockReader`/`UsernameReader` pattern. The notifications module
binds the publisher, sender, and the rest of its services in its own child container. Because
controllers and the publisher are resolved at request time, module registration order does not
change runtime behavior; register `NotificationsModule` after `MessagesModule` in
`Application` for readability.

## 6. Core contracts

### 6.1 Event catalogue

`src/core/notifications/notification-event.ts` defines a Zod schema and inferred type:

```ts
type NotificationEvent =
  | { type: 'message_created'; chatId; messageId; senderId; occurredAt }
  | { type: 'message_reply'; chatId; messageId; senderId; replyToMessageId; occurredAt }
  | {
      type: 'mention_created';
      chatId;
      messageId;
      senderId;
      mentionedUserIds: string[];
      occurredAt;
    };
```

Fields are validated as uuidv7 strings, ISO timestamps, and finite non-empty ID arrays. The
schema rejects unknown keys. All times are `Date` values in domain code and serialized in the
outbox payload.

### 6.2 Publisher port

`NotificationPublisher.publish(event: NotificationEvent): Promise<void>` accepts one
validated event. It owns recipient resolution, mute filtering, outbox persistence, and
enqueueing. For `message_created` and `message_reply`, recipients are active chat members
excluding the sender. For `mention_created`, recipients are the event’s `mentionedUserIds`
intersected with active chat members, also excluding the sender. It is root-scoped and safe to
call from request-scoped services.

### 6.3 Sender port

`NotificationSender.send(input: NotificationDelivery): Promise<void>` receives:

- `deliveryId` — the outbox row ID, used by adapters for idempotency;
- `targetId`, `platform`, and the decrypted handle in memory;
- `type`, `chatId`, `messageId`, `senderId`, and optional `mentionedUserId`;
- `occurredAt`.

The only binding in this phase is `LoggingNotificationSender`, which writes target ID,
platform, handle hash, delivery ID, and event type at debug level. It never logs the raw handle
or a message body.

### 6.4 Cross-module reader ports

- `NotificationRecipientReader.listActiveUserIds(chatId): Promise<string[]>`
- `NotificationMuteReader.isMuted(userId, chatId, at: Date): Promise<boolean>`

`NotificationRecipientService` in the messages module implements the first using
`ChatMemberRepository.listByChat` and active-membership state. `NotificationMuteService`
implements the second using `ChatMemberRepository.find` and `MuteState.from(member, at)`, the
same projection used by `MuteService`. Both are bound to root symbols by `MessagesContainer`.

## 7. Message hook behavior

- `MessageService.send`, `sendMedia`, `sendMediaFromUpload`, and `forward` publish
  `message_created` after the message and mention sync succeed.
- When `replyToMessageId` is non-null, the same send also publishes `message_reply`.
- `MentionService.sync` returns the resolved mentioned user IDs; the publisher receives them
  as one `mention_created` event. Those users are already chat members under existing rules,
  and the publisher excludes the sender from notification delivery even though self-mentions
  remain valid inbox rows.
- Secret-chat sends publish nothing. Drafts, edits, deletes, self-destruct expiry, and media
  upload events publish nothing in this phase.
- Publishing is wrapped in `try/catch`; failures are logged with event type, chat ID, and
  message ID, then swallowed. The message response is unaffected.

## 8. Persistence

Schema file: `src/core/database/schema/notifications.schema.ts`, exported once from
`src/core/database/schema/index.ts`. All names are explicit and follow repository conventions.

### 8.1 `notification_targets`

- `id uuidv7` primary key.
- `user_id uuid` → `users(id) ON DELETE CASCADE`.
- `platform text` with check in `web`, `ios`, `android`, `custom`.
- `handle_ciphertext text`, `handle_iv text`, `handle_auth_tag text` — AES-256-GCM output,
  base64url encoded; raw handle is never stored.
- `handle_hash char(64)` — SHA-256 hex, used for dedupe and log-safe identification.
- `handle_hint text` — last up to four characters of the raw handle, for caller display only,
  with a check that length is between 1 and 4.
- `label text` nullable, bounded length.
- `created_at`, `updated_at` timestamptz; `revoked_at` nullable timestamptz.
- Partial unique index on `(user_id, handle_hash)` where `revoked_at is null`.
- Index on `(user_id, created_at DESC)` for caller listing.

### 8.2 `notification_outbox`

- `id uuidv7` primary key.
- `event_id uuid` — groups fan-out rows from one published event.
- `target_id uuid` → `notification_targets(id) ON DELETE RESTRICT`; targets are soft-revoked,
  not deleted.
- `user_id uuid` → `users(id) ON DELETE CASCADE`.
- `type text` with check in `message_created`, `message_reply`, `mention_created`.
- `payload jsonb` — validated payload containing only IDs and `occurredAt`.
- `status text` with check in `pending`, `sent`, `failed`, `dead`.
- `attempts integer` with check `>= 0`, `next_attempt_at`, `last_error text`, `sent_at`.
- `created_at`, `updated_at` timestamptz.
- Unique constraint `(event_id, user_id, type)` for idempotency.
- Indexes `(status, next_attempt_at)` and `(user_id, created_at DESC)`.

Repositories inject `CORE_TYPES.Db`, map rows through mapper classes, and wrap unique violations
with `UniqueConstraintException` via `PostgresErrorInspector`. Drizzle types never leave the
data layer. Generate the migration with `npm run db:generate`, review the SQL, and add both
tables to `tests/helpers/test-app.ts` truncation.

## 9. Target encryption

`NotificationTargetCipher` in the notifications data layer owns AES-256-GCM encryption and
decryption of handles. It uses a base64url-encoded 32-byte key from
`NOTIFICATION_TARGET_ENCRYPTION_KEY`, validated by `AppConfig` when notifications are enabled.
It generates a fresh 12-byte IV per encryption and returns ciphertext, IV, and auth tag
separately. Decryption failures raise a domain error that the delivery worker records as a
failed attempt; they never expose the ciphertext in logs.

## 10. HTTP surface

All routes are registered through `DocumentedRouter` with `operationId`, tags, summary,
request schemas, and response schemas. The same Zod schemas validate in controllers. Responses
use `ApiResponse`.

| Method | Path | Operation | Notes |
| ------ | ---- | --------- | ----- |
| `POST` | `/api/notifications/targets` | `notifications.createTarget` | `{ platform, handle, label? }`; 201 with record, no handle |
| `GET` | `/api/notifications/targets` | `notifications.listTargets` | Active targets only, newest first |
| `DELETE` | `/api/notifications/targets/:targetId` | `notifications.revokeTarget` | Idempotent soft revoke; 204 |

- `handle` is a non-empty opaque string with a bounded length; malformed values reuse
  `VALIDATION_ERROR`.
- A user may have at most `NOTIFICATION_MAX_TARGETS_PER_USER` active targets (default 20).
  Exceeding the limit returns `409 NOTIFICATION_TARGET_LIMIT_EXCEEDED`.
- Revoking someone else’s target returns `404 NOTIFICATION_TARGET_NOT_FOUND`, never revealing
  ownership.
- Routes require bearer auth and verified email, matching other feature routers.

There is no outbox REST endpoint. Delivery is observable only through tests and the fake
sender.

## 11. Delivery worker and reconciliation

- Queue name: `notification-delivery`; job data: `{ outboxId }`; job ID is the outbox ID so
  BullMQ deduplicates retries and requeues.
- `NotificationDeliveryWorker` starts in `NotificationsModule.initialize()` and closes in
  `stop()`, matching the pin and self-destruct cleanup workers.
- On success the row becomes `sent` with `sent_at`. Provider failure increments `attempts`,
  sets `last_error`, and schedules a bounded exponential backoff. After
  `NOTIFICATION_MAX_ATTEMPTS` the row becomes `dead`.
- Before sending, the worker re-reads the target and calls `NotificationMuteReader` again. A
  revoked target or active mute suppresses provider delivery and marks the row `sent`; no
  `last_error` is set.
- `NotificationReconciler.requeuePending()` runs on startup and re-adds pending jobs with the
  stable job ID. This closes the crash window between outbox commit and enqueue.
- If enqueueing fails after commit, the publisher leaves the row `pending` and logs; startup
  reconciliation will retry it.

## 12. Errors, configuration, and documentation

New public codes mapped in `ErrorMapper` and declared in OpenAPI components:

- `NOTIFICATION_TARGET_NOT_FOUND` → 404
- `NOTIFICATION_TARGET_LIMIT_EXCEEDED` → 409

Configuration added to `AppConfig`, `src/types/env.d.ts`, and `.env.example`:

- `NOTIFICATIONS_ENABLED` (default `true`)
- `NOTIFICATION_TARGET_ENCRYPTION_KEY` (required when enabled; base64url 32 bytes)
- `NOTIFICATION_MAX_TARGETS_PER_USER` (default `20`)
- `NOTIFICATION_QUEUE_CONCURRENCY` (default `5`)
- `NOTIFICATION_MAX_ATTEMPTS` (default `5`)
- `NOTIFICATION_BACKOFF_MS` (default `1000`)

When `NOTIFICATIONS_ENABLED=false`, the publisher no-ops and the target router still returns
`404` rather than exposing disabled behavior. README documents the routes, event catalogue,
payload privacy rule, mute behavior, queue lifecycle, configuration, and the fact that no real
push provider is present yet.

## 13. Testing strategy

### Unit tests

- Event Zod schemas accept valid events and reject unknown keys, bad UUIDs, and empty mention
  arrays.
- `NotificationTargetCipher` round-trips handles, uses a fresh IV, rejects tampered tags, and
  emits distinct hashes for distinct handles.
- Fan-out resolves active members only for message/reply events, uses only mentioned user IDs
  for mention events, excludes the sender, applies mute filtering, and produces one row per
  `(eventId, userId, type)`.
- Outbox repository deduplicates and maps status/attempt fields correctly.
- Worker transitions cover success, retry, dead-letter, revoked target, and muted recipient;
  startup reconciliation re-enqueues pending rows with stable job IDs.
- `LoggingNotificationSender` never logs raw handles or message bodies.

### Integration tests

- Target create/list/revoke requires auth and verified email; validation, limit, ownership, and
  204 revoke behavior are covered.
- Sending a cloud message produces the expected outbox rows; replies and mentions add their
  events; secret-chat sends produce none.
- A muted recipient gets no row at publish; a recipient who mutes before delivery is suppressed
  by the worker recheck.
- Forcing `NotificationPublisher.publish` to throw still returns a successful message send and
  leaves the message persisted.
- Outbox payloads contain no body, preview, key, or descriptor.
- Generated migration and `npm run db:check` show no drift.

### Verification

Run `npm run verify` and `npm run db:check`. Smoke-test target registration/revocation and a
two-user message/mention flow with a capturing sender, then remove temporary users and stop any
processes started for the smoke test. Nothing is pushed without explicit instruction.

## 14. Risks and mitigations

- **Missed events on enqueue failure:** outbox rows remain `pending`; startup reconciliation
  re-enqueues them with stable job IDs.
- **Mute changes after publish:** the worker rechecks mute immediately before calling the
  sender.
- **Target revocation after publish:** the worker rechecks `revoked_at` and suppresses delivery.
- **Handle exposure:** handles are encrypted at rest, hashed for identification, decrypted only
  in the worker, and redacted from logs and HTTP responses.
- **Encryption-key rotation:** not supported in this phase; documented as a prerequisite for
  production key rotation work.
- **No real provider:** delivery is verified only through the sender port; a future phase must
  add an adapter and provider-side tests.
- **Fan-out cost on large chats:** recipient resolution and mute checks are bounded by active
  chat membership; load testing with group/channel scale is deferred with the first real
  provider.

## 15. Definition of done

1. `npm run verify` and `npm run db:check` pass.
2. The target CRUD and message/mention notification flows are smoke-tested with at least one
   success and one error path.
3. README, `.env.example`, OpenAPI components, and the migration are updated.
4. Temporary users/processes are removed and nothing is pushed.
5. The spec remains the single source of truth for the subsequent implementation plan.
