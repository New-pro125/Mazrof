# Design — notifications Web Push provider and durable relay

Status: written after section-by-section approval on 2026-11-24; awaiting written-spec review.

This spec extends `2026-11-24-notifications-design.md`. That document remains the source of truth
for the foundation; this document supersedes its provider-only and single-batch reconciliation
decisions.

## 1. Context and intent

The notifications foundation is implemented and verified. It persists encrypted targets and an
IDs-only outbox, fans out message/reply/mention events, retries through BullMQ, suppresses muted
chats and revoked targets at delivery time, and binds a fake/logging sender to the core
`NotificationSender` port. Three handoff risks remain:

- there is no real provider, so nothing reaches a device;
- startup reconciliation re-enqueues at most one 500-row batch, so a longer enqueue outage can
  leave committed outbox rows undelivered;
- a few small review notes remain around OpenAPI error responses, target-limit atomicity,
  duplicated queue naming, and an unused binding symbol.

Success means one real Web Push/VAPID adapter is available behind the existing port, the
acknowledged reconciliation backlog is drained and periodically relayed, no message content or
E2EE material is exposed, and the existing best-effort producer and mute/revocation behavior does
not regress.

## 2. Confirmed decisions

1. **Real provider:** Web Push with VAPID is the first real adapter.
2. **Stable port:** `NotificationDelivery` and the core `NotificationSender` port are unchanged.
3. **Structured web target:** `POST /api/notifications/targets` accepts a structured
   `subscription` object for `platform: 'web'`; other platforms keep the opaque `handle` field.
4. **No schema migration:** the canonical subscription string is encrypted into the existing
   `notification_targets` handle columns. The endpoint is used as the dedupe/hint identity.
5. **Configurable provider:** `NOTIFICATION_PROVIDER=webpush|logging`; `webpush` is the default
   and requires VAPID configuration. `logging` is an explicit local/test mode with no silent
   fallback.
6. **Drained reconciliation:** due `pending` rows are re-enqueued in batches until drained at
   startup and then on a configured interval. No claim state, new status, or migration is added.
7. **IDs-only payload:** push payloads carry identifiers and event type only, never message
   bodies, previews, encryption keys, or E2EE descriptors.
8. **No new public error codes:** existing validation, not-found, limit, and internal error codes
   are reused.

## 3. Non-goals

- FCM, APNs, provider routing by platform, or a multi-provider registry.
- Real browser/service-worker/client UI work or real device delivery verification.
- Auto-revocation of Web Push subscriptions after `404/410` responses.
- Presence, unread counts, mark-read, preview toggles, group/channel events, or voice calls.
- Persistence of Web Push subscription fields in dedicated new columns or tables.
- Exactly-once delivery guarantees or a processing-claim/lease mechanism.
- Changes to the event catalogue, message hooks, or outbox payload schema.

## 4. Architecture

```text
POST /api/notifications/targets (web)
  -> NotificationTargetController
  -> NotificationTargetService
  -> WebPushSubscriptionCodec.encode(subscription)
  -> NotificationTargetCipher.encrypt(canonical, identity = endpoint)
  -> NotificationTargetRepository.createWithinLimit(...)

Worker delivery
  -> decrypt target handle
  -> WebPushNotificationSender.send(delivery)
       -> WebPushSubscriptionCodec.decode(handle)
       -> web-push.sendNotification(subscription, IDs-only payload, { topic, TTL })

Reconciliation
  -> startup drain: findPending(batch) -> queue.enqueue(outboxId) until drained/no progress
  -> interval drain: same path, guarded against overlap
```

The core port and delivery contract stay in
`src/core/notifications/notification-sender.ts`. `WebPushNotificationSender` and the subscription
codec live in the notifications module data layer. The child container selects one
`NotificationSender` implementation:

- `webpush` → `WebPushNotificationSender`;
- `logging` → `LoggingNotificationSender`.

`NotificationsModule.configure()` awaits the first reconciliation drain, starts the delivery
worker, then starts the relay timer. `dispose()` stops the timer before closing the worker and
queue. When `NOTIFICATIONS_ENABLED=false`, the module is not mounted and no worker, queue, or
relay timer starts, matching the existing behavior.

## 5. Target registry changes

### 5.1 Request contract

`createTargetSchema` becomes a platform-aware discriminated union:

```ts
// web
{
  platform: 'web';
  subscription: { endpoint: string; p256dh: string; auth: string };
  label?: string;
}

// ios | android | custom
{
  platform: 'ios' | 'android' | 'custom';
  handle: string;
  label?: string;
}
```

- `endpoint` is an HTTPS URL no longer than 2048 characters.
- `p256dh` and `auth` are base64url strings of 1–256 characters.
- `handle` remains 1–2048 characters for non-web platforms.
- `label` remains optional and 1–120 characters.
- Every union member rejects unknown fields.

### 5.2 Encoding and persistence

- `WebPushSubscriptionCodec` canonicalizes `{ endpoint, p256dh, auth }` into a versioned string,
  decodes it back, and rejects malformed or unknown versions as provider delivery failures.
- `NotificationTargetCipher.encrypt(handle, identity?)` uses `identity` only for `handleHash` and
  `handleHint`. Web targets pass `endpoint`; non-web targets pass the raw handle and keep current
  behavior.
- The response schema is unchanged: `id`, `platform`, `handleHash`, `handleHint`, `label`,
  `createdAt`, and `updatedAt`. No endpoint, keys, plaintext handle, or ciphertext is returned.
- There is no new migration. The existing partial unique index on
  `(user_id, handle_hash)` where `revoked_at is null` continues to dedupe active targets. Because
  the endpoint is the identity, registering the same endpoint again while a target is active
  returns `409 CONFLICT`; clients must revoke the old target before replacing rotated keys.

### 5.3 Atomic target limit

Move the per-user limit check out of `NotificationTargetService` into a transactional repository
method, for example `createWithinLimit(userId, maxActive, input)`. The transaction locks the
user row before counting active targets, so concurrent registrations for one user cannot both
pass the limit. The repository returns `null` when the limit is reached; the service translates
that into the existing `409 NOTIFICATION_TARGET_LIMIT_EXCEEDED` domain error. No advisory locks
or session-level PostgreSQL features are used.

## 6. Web Push adapter

- Add a pinned `web-push` dependency and update the lockfile.
- The injectable `WebPushClient` adapter initializes VAPID once in its constructor via
  `setVapidDetails(subject, publicKey, privateKey)` and owns the `web-push` call, keeping the
  process-global client out of `WebPushNotificationSender`.
- On `send(delivery)`, the sender decodes the handle supplied by the worker with
  `WebPushSubscriptionCodec` and calls the injected client.
- The payload is JSON containing only `type`, `chatId`, `messageId`, `senderId`, `occurredAt`, and
  `mentionedUserId` when present. The client fetches message details through existing
  authenticated endpoints.
- Use a bounded TTL of 86,400 seconds and a Web Push `topic` derived from the hyphenless outbox
  ID. This reduces duplicate visible notifications across retries but is not exactly-once
  delivery.
- Provider errors are normalized into sanitized domain errors. Logs include `deliveryId`,
  `targetId`, `handleHash`, platform, and status code when available. They never include the
  endpoint, subscription keys, VAPID private key, or push payload body.
- `404/410` responses are logged and retried through the existing outbox state machine; automatic
  target revocation is deferred.

## 7. Configuration

Extend `NotificationConfig`, `AppConfig`, `src/types/env.d.ts`, `.env.example`, and README with:

| Variable                             | Default    | Purpose                                                    |
| ------------------------------------ | ---------- | ---------------------------------------------------------- |
| `NOTIFICATION_PROVIDER`              | `webpush`  | Selects `webpush` or `logging` sender implementation.       |
| `NOTIFICATION_VAPID_SUBJECT`         | required   | `mailto:` or HTTPS VAPID subject, required for `webpush`.   |
| `NOTIFICATION_VAPID_PUBLIC_KEY`      | required   | VAPID public key, required for `webpush`.                   |
| `NOTIFICATION_VAPID_PRIVATE_KEY`     | required   | VAPID private key, required for `webpush`.                  |
| `NOTIFICATION_RECONCILE_BATCH_SIZE`  | `500`      | Maximum pending rows loaded per reconciliation batch.       |
| `NOTIFICATION_RELAY_INTERVAL_MS`     | `60000`    | Periodic reconciliation interval.                           |

`NOTIFICATION_RECONCILE_BATCH_SIZE` and `NOTIFICATION_RELAY_INTERVAL_MS` must be positive
integers. Existing notification variables are unchanged. All values are read through
`EnvironmentReader`.
When `NOTIFICATION_PROVIDER=logging`, VAPID values are not required. When
`NOTIFICATION_PROVIDER=webpush`, missing or malformed values fail fast at boot. The test setup
selects `logging` explicitly and keeps the existing test encryption key; focused Web Push sender
tests mock `web-push` and do not require live VAPID credentials.

## 8. Reconciliation and worker lifecycle

- `NotificationReconciler.requeuePending()` repeatedly calls `findPending(batchSize)` and enqueues
  each row with its stable outbox ID.
- Enqueue failures are logged per row. If a batch records no successful enqueue, the drain stops
  and resumes on the next interval instead of spinning.
- A guarded interval timer prevents overlapping drains. The startup drain awaits completion
  before the worker starts.
- Only rows with `status = 'pending'` and a due `next_attempt_at` are selected. `failed` and
  `dead` rows are not changed by reconciliation.
- The delivery worker keeps delivery-time mute and target-revocation checks and the existing
  `sent`/`failed`/`dead` transitions with exponential backoff.
- No processing claim, new status, or migration is introduced. Duplicate device notifications
  remain possible in the narrow interval between a successful provider call and the `sent` status
  write.

## 9. HTTP, errors, and documentation

- Update `notificationContracts` and request schemas to document the structured web target.
- Add `commonErrorResponses` to all three notification operations.
- No new public error codes are added; `VALIDATION_ERROR`, `NOTIFICATION_TARGET_NOT_FOUND`,
  `NOTIFICATION_TARGET_LIMIT_EXCEEDED`, and existing internal error handling cover this change.
- Move the duplicated queue name into one shared declarative constant used by the queue and
  worker.
- Remove the unused `NOTIFICATION_TYPES.NotificationSender` symbol.
- Update README sections for the target request shape, Web Push provider behavior, IDs-only push
  payload, VAPID configuration, configured provider modes, relay behavior, and remaining risks.

## 10. Testing strategy

### Unit tests

- Config accepts `webpush` with valid VAPID values, accepts `logging` without VAPID values, and
  rejects missing/malformed provider or VAPID configuration in `webpush` mode.
- Subscription codec round-trips valid subscriptions and rejects malformed JSON or unknown
  versions.
- Web Push sender calls `web-push` with the decoded subscription, IDs-only payload, expected
  topic/TTL, and sanitized error logging on provider failure.
- Reconciler drains more than one batch, stops when a batch makes no progress, schedules periodic
  drains, and does not overlap runs.
- Target limit behavior is covered through the transactional repository path.

### Integration tests

- Create/list/revoke a structured web target; verify plaintext endpoint and keys never appear in
  responses.
- Validation errors for a malformed web subscription and an ownership error on revoke are
  covered.
- Existing non-web `handle` targets still register and list correctly.
- Message, reply, and mention flows still produce the same outbox rows and payloads.
- Generated OpenAPI contains each `notifications.*` operation once and includes the shared error
  responses.

### Verification

Run `npm run verify` and `npm run db:check`. Smoke-test target create/list/revoke with one success
and one error path using the `logging` provider so no external push is sent. Stop any API process
started for the smoke test and remove temporary users. Nothing is pushed without explicit
instruction.

## 11. Risks and mitigations

- **No real device verification:** the adapter is tested with a mocked provider; browser
  subscription and service-worker behavior must be verified by clients.
- **Expired subscriptions:** `404/410` responses are retried and eventually dead-lettered rather
  than auto-revoked; clients should revoke stale targets. Re-registering an endpoint whose target
  is still active also returns `409 CONFLICT` until it is revoked.
- **Duplicate notifications:** the `topic` derivation reduces but does not eliminate duplicates in
  the send/status-write window; exactly-once delivery is explicitly out of scope.
- **New secrets:** VAPID private keys must be stored in the same secret channel as other keys and
  never logged.
- **Load:** a short `NOTIFICATION_RELAY_INTERVAL_MS` increases database and Redis reads; the
  default is one minute and the batch size is configurable.
- **Startup delay:** a very large pending backlog can make the awaited startup drain slow; the
  no-progress break bounds repeated failures, and the relay continues afterward.

## 12. Definition of done

1. `npm run verify` and `npm run db:check` pass.
2. Unit and integration tests cover the Web Push adapter, structured target registry, and drained
   reconciliation.
3. README, `.env.example`, OpenAPI contracts, config declarations, and lockfile are updated.
4. Target HTTP smoke test passes with a success and an error path; temporary users and processes
   are cleaned up.
5. Nothing is pushed without explicit instruction.
