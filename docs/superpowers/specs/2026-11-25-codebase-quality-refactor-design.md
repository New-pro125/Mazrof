# Whole-Codebase Quality Refactor Design

> **Status:** Accepted for planning on 2026-11-25. This document is a read-only review and
> design authority. The implementation plan is
> `docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md`. No product source files are
> changed by this document.

## 1. Context and authority

Review performed at `d7a690c1a79bc737a9eb2a769af993082b561fbe` on a clean `main` working tree.
Four read-only reviewer agents examined, without overlap:

1. notifications: `src/modules/notifications/**`, notification tests, and the two notification
   design/plan documents;
2. messages: `src/modules/messages/**`, `messaging.schema.ts`, and message tests;
3. auth and shared core: `src/modules/auth/**`, `src/core/**` except notification-specific files,
   `src/types/**`, and auth/core tests;
4. remaining subsystems: `src/app/**`, media, E2EE, health, HTTP/OpenAPI server plumbing, metrics,
   cache, queue, logging, database, test infrastructure, scripts, and Docker configuration.

There is no `GLOSSARY.md` and no `docs/adr/` directory, so the effective local decision records are
the existing specs and plans under `docs/superpowers/`. Where this design changes a prior decision,
the change is called out explicitly in §7.

Baseline evidence already established before this review:

- `npm run verify` passed: 113 test files, 624 tests.
- `npm run db:check` reported no schema drift.
- `npm audit --omit=dev` reported 0 production vulnerabilities across 222 production dependencies.
- 431 TypeScript files total; 24,244 source lines under `src/`.
- Largest files: `message.openapi.ts` (765), `app.config.ts` (746), `auth.openapi.ts` (509),
  `message.service.ts` (507), `postgres-chat-member.repository.ts` (499), `messages.router.ts`
  (476), `domain.error.ts` (438), `media.service.ts` (409), `postgres-message.repository.ts`
  (386), `messaging.schema.ts` (368), `mfa.service.ts` (320), `auth.router.ts` (309),
  `group.service.ts` (303), `auth.schema.ts` (302), `auth.container.ts` (283),
  `postgres-chat.repository.ts` (263), `postgres-mfa.repository.ts` (263),
  `token.service.ts` (261).

## 2. Direction from the human partner

The original brief was a whole-codebase quality review plus a staged refactor plan, delivered as
committed repo docs with no source changes in this pass. The human partner then directed that the
plan must **solve every problem named by the reviewer agents, including items any agent labelled
optional or consider**. In this design, "optional" means sequencing priority only; it never means
omission. Flag-only recommendations from the agents are converted into explicit plan tasks with
tests and acceptance criteria.

## 3. Constraints

These constraints apply to every future implementation task in the linked plan:

- No new runtime or development dependencies. Existing libraries, Node built-ins, TypeScript,
  Drizzle, Inversify, Passport, Zod, Pino, BullMQ, Vitest, and Express 5 must be sufficient.
- Preserve environment variable names. Additions are allowed only when a finding requires them,
  and must update `.env.example`, `README.md`, and `src/types/env.d.ts` together.
- Preserve the single JSON response envelope and the `requestId` source. Where an existing route
  already violates the documented contract, correct the implementation toward the envelope rather
  than changing the envelope.
- Keep `ErrorMapper` as the only place that chooses HTTP status codes. Module-owned error catalogs
  may be registered with it, but may not select statuses themselves.
- Keep raw `pg.Pool` (`CORE_TYPES.PgPool`) limited to health checks and migration tooling.
- Keep modules depending on `core`, never on another feature module's data layer. Cross-module
  behavior stays behind a `core` port.
- Keep behavior in classes with constructor injection. Declarative values, framework callbacks,
  and type-only exports may remain module-level.
- Auth/security changes are narrow, transactional adapters with dedicated concurrency tests. They
  are not broad rewrites of login, MFA, OAuth, or token issuance.
- Every intentional behavior change must be named in §6 and pinned by a test. Pure refactors must
  leave existing tests unchanged.

## 4. Complete findings register

Severity labels are normalized to the project review vocabulary. "High" from an agent maps to
**Required**; "Medium-high"/"Medium" maps to **Optional** unless it is a correctness or security
defect, which maps to **Required**; "Low" maps to **Consider**.

### 4.1 Notification subsystem

| ID | Severity | Files | Problem | Structural remedy |
|---|---|---|---|---|
| N1 | **Required** | `notifications.container.ts:61-66`, `web-push-notification-sender.ts:44`, `web-push-subscription.codec.ts`, `notification-target.service.ts:56-69`, `notification.schemas.ts`, `app.config.ts:345-347,583-595`, `tests/setup.ts:12`, `README.md:519-565,860-881` | Global provider selection is coupled to a web-only handle format. With `webpush` default, `ios`/`android`/`custom` targets are accepted but decoded as Web Push subscriptions at delivery, becoming `dead` rows. Tests force `logging`, so the path is untested. | Add a narrow target-handle adapter with `read(handle)` per stored format and an explicit guard so non-web handles are rejected or routed only to a compatible adapter. Do not add a multi-provider registry. |
| N2 | **Required** | `core/notifications/notification-event.ts`, `notification-publisher.service.ts:64-77`, `entities/notification-outbox-record.ts`, `notification-delivery.worker.ts:81-86`, `web-push-notification-sender.ts:45-52`, `postgres-notification-outbox.repository.ts`, three notification tests | The IDs-only payload concept is expressed in an event union, an untyped `Record<string, unknown>`, and a delivery shape. The worker uses unchecked `String(...)` casts; `replyToMessageId` is persisted but never consumed. | Add one `NotificationPayloadCodec` in the logic layer with a discriminated `NotificationPayload`, `toOutboxPayload(event)`, and `toDelivery(record)`. Keep the wire payload IDs-only. |
| N3 | **Required** | `web-push-notification-sender.ts:3,34-41`, `web-push-notification-sender.test.ts:5-34,68-101`, `vitest.config.ts:18`, `notifications.container.ts:57-64`, `app.config.ts:430-456` | The `web-push` package is process-global state; VAPID is configured as a constructor side effect. `isolate: false` forces `vi.hoisted`, `vi.resetModules`, dynamic imports, and `doUnmock`. Provider selection itself is untested. | Extract an injectable `WebPushClient` adapter that owns `setVapidDetails` and `sendNotification`; inject it into `WebPushNotificationSender`. Add provider-selection tests. This supersedes Web Push spec §6's constructor-side-effect sentence. |
| N4 | **Optional** | `ports/notification-target.repository.ts` (7 methods), `postgres-notification-target.repository.ts:20-41,43-87,146-157`, `notification-target.service.ts`, `notification-target-repository.test.ts` | `create()` and `countActive()` are test-only. `create` and `createWithinLimit` duplicate insert/returning/error handling; the active-target predicate repeats six times. The port is nearly as complex as the implementation. | Make `createWithinLimit` the only production create path, add private `insertTarget()` and `activeForUser()` helpers, and drop or narrow the test-only methods. |
| N5 | **Optional** | `app.config.ts:345-467,583-595`, `types/env.d.ts:55-66`, `notification-config.test.ts`, `.env.example:193-205`, `README.md:860-881` | Feature-specific VAPID rules and 12 positional constructor parameters live in shared `AppConfig`; every config test repeats positional noise. | Move the implementation to `core/config/notification.config.ts`, re-export from `app.config.ts`, and accept one typed options object. Environment reading stays in `EnvironmentReader`. |
| N6 | **Optional** | `notification.schemas.ts`, `entities/web-push-subscription.ts`, `web-push-subscription.codec.ts`, `notification-target.service.ts:57-69`, `web-push-notification-sender.ts` | One subscription concept has flat HTTP, nested domain, and encoded canonical shapes; the nested type-only entity is shallow and mapping is manual. | Derive the codec input from `webPushSubscriptionSchema`; make `encodeSubscription(input)` accept the flat DTO and keep the nested shape private to the adapter boundary. |
| N7 | **Optional** | `web-push-notification-sender.ts:17-23`, `web-push-subscription.codec.ts:5-11`, `notification-target-cipher.ts:14-20`, `notification-target.service.ts:12-26`, `postgres-notification-target.repository.ts:29-40,73-86`, `error-mapper.ts:62-63` | Five tiny exception subclasses repeat the same pattern; two repository create paths duplicate three-branch catch logic. | Use one module-level typed exception set/factory, keep existing public codes, and share `wrapCreateFailure(error)`. |
| N8 | **Optional** | `notification-target.service.ts`, `notification-delivery.worker.ts`, `notification-publisher.service.ts`, `notification-reconciler.service.ts`, `notifications.container.ts`, two repository ports | Logic imports concrete cipher, codec, and queue classes instead of ports, forcing `as never` test doubles. | Add one narrow `NotificationEnqueuer` port and, only if N1 requires it, a target-handle adapter. Do not add one-method ports for every stateless helper. |
| N9 | **Consider** | `core/notifications/notification-publisher.ts`, `notification-mute.reader.ts`, `notification-recipient.reader.ts`, `noop-notification-publisher.ts`, `data/notification-queue-name.ts`, `entities/web-push-subscription.ts`, `notification-delivery.queue.ts`, `notification-delivery.worker.ts`, `notification-outbox.test.ts` | Shallow cross-module reader ports are intentional, but the Noop comment is stale, the `{ outboxId }` job type is duplicated, and there is no assertion that a sender is invoked end-to-end. | Keep the mandated reader ports and queue-name constant. Reuse `NotificationDeliveryJob`, rewrite the Noop comment as a permanent disabled-notifications adapter description, and add an end-to-end sender assertion. |
| N10 | **Consider** | `notifications.module.ts:26-35`, `tests/helpers/test-app.ts`, `notification-reconciler.service.ts`, `notification-reconciler.test.ts`, `web-push-notification-sender.test.ts`, `notification-target-api.test.ts` | Missing tests: startup drain with seeded backlog, provider selection through the container, worker → sender invocation, config read through `EnvironmentReader`, strict union rejection of unknown fields, malformed base64url codec decode, and non-web target under `webpush`. The no-progress guard is deliberate. | Add focused tests at existing seams. Do not add claim state, leases, new statuses, or a migration. |

### 4.2 Messages subsystem

| ID | Severity | Files | Problem | Structural remedy |
|---|---|---|---|---|
| M1 | **Required** | `messages.router.ts:27-474` | A 37-route table repeats `requireAuth.handle`, `requireVerifiedEmail.handle`, optional limiter, and `req.container.get(...)`. Rate-limit policy is visually implicit and inconsistent for history, member search, mentions, and pins versus draft/search routes. | Add a typed `MessagesRouteRegistrar` adapter with `register(method, path, contract, controllerToken, action, policy)`. Keep an explicit per-route `policy` object so current middleware order and limits are unchanged. |
| M2 | **Required** | `message.service.ts:76-94,96-223,225-299`, `tests/unit/message-media.service.test.ts:117-135` | `MessageService` has 14 constructor dependencies and three near-identical send pipelines repeating secret-chat rejection, membership, post permission, block check, reply validation, expiry lookup, create, mention sync, notification publish, and draft clear. | Add a `MessageSendCoordinator` with a `PreparedSend` seam: one shared guard method, payload-specific builders, and one finish step. Reduce constructor pressure without changing guard order. |
| M3 | **Required** | `postgres-chat-member.repository.ts:272-337,339-405`, `ports/chat-member.repository.ts:58-78` | `addMany` and `addInvitee` duplicate chat-row lock, active-member load, cap check, newcomer filtering, upsert loop, mapping, and error wrapping. | Add one private transactional `addMembersWithCap(chatId, ids, role, maxMembers|null, errorContext)` and have both public methods delegate. |
| M4 | **Required** | `chat.service.ts:156-191,193-228` | `createDirect` inserts chat and memberships across separate statements while `createSecretChat` uses transactional `createWithMembers`; a failure leaves an unusable chat. | Reuse `createWithMembers` for direct chats, preserving `UniqueConstraintException` handling and `findDirectByKey` winner refetch. |
| M5 | **Optional** | `message.service.ts:312-328` | `remove` performs four sequential side effects; a partial failure can leave soft-deleted messages with stale mention/pin metadata. External media release cannot join a DB transaction. | Add repository-level `softDeleteWithCleanup` for the three DB mutations, then call `mediaAccess.releaseIfUnreferenced` after commit with explicit failure semantics. |
| M6 | **Optional** | `pin-cleanup.worker.ts:10-14,18-92`, `self-destruct-cleanup.worker.ts:13-17,21-114` | Both cleanup modules duplicate BullMQ queue/worker construction, error handlers, repeat scheduling, `isRunning`, `close`, and bounded loops. | Extract an in-module `RepeatableCleanupWorker` base adapter; subclasses provide queue/job names, interval, logger label, and `process`. Keep differing termination rules. |
| M7 | **Optional** | `message.openapi.ts:43-235,242-765`, `message.schemas.ts:12-39` | The 765-line OpenAPI contract is a large table. Request schemas are correctly shared, but response schemas and descriptions are inline and repetitive. | Add a response-schema factory keyed by presenter/resource contract. Keep request schemas shared and retain `satisfies Record<string, RouteContract>`. |
| M8 | **Optional** | `mention.service.ts:46-80`, `message.controller.ts:152-181`, `mention.controller.ts:24-61` | `MentionService` has pure pass-through methods while inbox presentation and `limit + 1` slicing live in controllers. | Move presentation/pagination behind a `MentionInboxPresenter` seam or collapse pure delegations. Preserve envelope shape. |
| M9 | **Consider** | `message.schemas.ts:53-60,77-80` | `chatParamsSchema` uses `canonicalUuidSchema`, but `messageParamsSchema` and `markReadSchema.messageId` use raw `z.uuid()`. | Use the canonical UUID schema for message IDs after verifying no caller depends on original casing; delivered as lowercase normalization. |
| M10 | **Consider** | `message.controller.ts:230-236` and parallel private `requireUser` helpers | Controllers re-assert `req.auth && req.isAuthenticated()` despite route middleware; the repeated defensive helper has low leverage. | Consolidate behind one typed web-layer `PrincipalReader` seam. Keep the guard semantics. |

### 4.3 Auth and shared core

| ID | Severity | Files | Problem | Structural remedy |
|---|---|---|---|---|
| A1 | **Required** | `password-reset.service.ts:101-111`, `postgres-password-reset.repository.ts:140-157` | Reset token consumption is not atomic: the token is marked used after password update and refresh revocation, so concurrent requests can both pass validation. | Add one conditional `claimResetToken(userId, tokenHash)` adapter using `UPDATE ... WHERE used_at IS NULL RETURNING`; mutate password/session only after a claim. Add concurrency tests. |
| A2 | **Required** | `mfa.service.ts:89-114,275-289`, `postgres-mfa.repository.ts:85-110`, `tests/setup.ts:8-9`, `tests/helpers/test-app.ts:47-48` | MFA challenge read/check/verify/attempt-increment/consume steps are split; conditional `consumeChallenge` is the real single-use guard. No MFA behavior tests exist. | Add one conditional `recordFailureOrConsumeChallenge` adapter; add unit/integration tests for attempt limits, replay, expiry, and concurrent correct codes. |
| A3 | **Required** | `auth.schemas.ts:76-80`, `totp.strategy.ts:25-35` | `verifyMfaSchema.challengeToken` is optional, but the Passport strategy rejects missing tokens as `MFA_CHALLENGE_EXPIRED`. | Make one shared DTO require `challengeToken`; add a 400-validation test for a missing token. |
| A4 | **Required** | `app.config.ts:24-469,512-699,715-745`, `environment.reader.ts:28-42`, `access-token.device-id.test.ts:7-20`, `turnstile-captcha.verifier.test.ts:7-24` | `AppConfig` assembles many value objects from long positional lists; `parseOrigins` duplicates `parseCsv`; unit tests need `as never`/`as AppConfig`. | Add an `Environment` adapter/value-object factory with named input records and shared `readInt`/`readCsv` primitives; preserve exported `AppConfig` shape. |
| A5 | **Required** | `auth.openapi.ts:497-509`, `oauth.controller.ts:33-37`, `auth.openapi.ts:58-63,134-138` | OAuth callback 200 contract documents `userResponse`, but JSON callbacks return `{ user, tokens }`; `authenticationResponse` already exists. | Change the contract to `authenticationResponse` and add a doc/controller parity test. This corrects documentation to match runtime. |
| A6 | **Optional** | `api-document.builder.ts:120-131`, `openapi.types.ts:5-10`, `auth.schemas.ts:39-41`, `token.controller.ts:42-47` | Logout body is documented as required, but `refreshToken` is optional and the controller parses `req.body ?? {}`. | Add `bodyRequired?: boolean` to `OpenApiRequestContract`, default `true`, set `false` for logout, and cover in an OpenAPI test. |
| A7 | **Optional** | `token.service.ts:167-189`, `ports/refresh-token.repository.ts:45`, `postgres-refresh-token.repository.ts:187-208` | `revokeSession` calls `listActiveForUser()` then `.find()` to locate one row. | Add `findActiveByIdAndUser(userId, sessionId)` to the port and use it from `TokenService`; leave `listSessions` unchanged. |
| A8 | **Optional** | `auth.router.ts:212-219,221-272`, `rate-limit.ts:60-69` | Protected MFA routes put `limiter.handle` before `requireAuth.handle`, unlike authenticated routes; changing order alters error precedence. | Add explicit public-challenge versus authenticated route helpers and tests for unchanged precedence before deciding order. |
| A9 | **Optional** | `metrics.router.ts:8-14,49-55` | Metrics 401 writes a JSON envelope directly instead of using `ApiResponse.fail`/`ErrorMapper`. | Inject root-scoped `ApiResponse` into `MetricsRouter`, preserve `WWW-Authenticate`, status, and requestId. |
| A10 | **Optional** | `environment.reader.ts:28-42`, `app.config.ts:69-84,261-335` | `readNumber` accepts fractions; attempt counts, TTLs, and ports are not consistently integer-validated. | Add `readInteger`/`readPositiveInteger` and use them for counts/TTLs/ports. This is an intentional config validation behavior change. |
| A11 | **Optional** | `types/env.d.ts:1-110`, `app.config.ts:520-698` | Ambient env typing has drifted from actual reads (`HTTP_*`, `METRICS_*`, `DOCS_ENABLED`, `TRUST_PROXY`, `APP_ORIGINS`, `DB_*`, `SMTP_TIMEOUT_MS`, `CAPTCHA_*`, `FACEBOOK_*`, cleanup intervals). | Derive env declarations from one environment schema/list rather than a hand-maintained ambient list. |
| A12 | **Consider** | Six auth controllers: `auth.controller.ts:153-159`, `mfa.controller.ts:115-121`, `email-verification.controller.ts:40-46`, `profile.controller.ts:27-33`, `privacy.controller.ts:33-39`, `block.controller.ts:43-49` | The same private `requireUser` helper is copied six times. | Consolidate into the shared `PrincipalReader` seam from M10. |
| A13 | **Consider** | `domain.error.ts:257-438`, `error-mapper.ts:20-64` | Core owns chat, E2EE, media, and group domain errors alongside auth errors. | Introduce module-owned error catalogs registered with the central `ErrorMapper`; keep only genuinely shared errors in core. |

### 4.4 Application, media, E2EE, HTTP, metrics, and test infrastructure

| ID | Severity | Files | Problem | Structural remedy |
|---|---|---|---|---|
| R1 | **Required** | `application.ts:132-175`, `app.container.ts:60-69`, `app.module.ts:3-8` | `initialize()` has no rollback; a failure after `connect()` leaves modules configured and pools open while `initialized` stays false, so `stop()` disposes nothing. One throwing `dispose()` aborts the rest. | Wrap initialization in `try/catch` with rollback via `Promise.allSettled`; make `stop()` always reach `container.dispose()` from `finally`; make provider disposal idempotent. |
| R2 | **Required** | `metrics.service.ts:49-66,77-91`, `documented-router.ts:41-70`, `application.ts:82,87` | `routeLabel()` reads `req.baseUrl` on `finish`, after Express restores it; nested mounts can lose prefixes or reuse stale routes. | Capture canonical route path or `operationId` at match time in `DocumentedRouter.register()` onto a request-local property; read it at `finish`, fall back to `unmatched`. |
| R3 | **Required** | `e2ee-device.service.ts:42-50`, `ports/e2ee-registry.repository.ts:22-40`, `postgres-e2ee-registry.repository.ts:89-97,236-243`, `e2ee.controller.ts:34-54`, `e2ee.router.ts:41-60` | Device listing issues one `countOneTimePrekeys()` query per device and returns every device with no page size. | Add bulk `countOneTimePrekeysByDevices(userId)`/`hasOneTimePrekeys(deviceIds)`, return `Map`/`Set`, preserve response shape, then add keyset pagination with a documented default cap. |
| R4 | **Optional** | `e2ee-device.service.ts:66-102,81-93`, `e2ee-key.service.ts:32-70` | Each one-time prekey rebuilds full registration input and re-verifies signing key and signatures up to 100 times. | Extract `assertOneTimePrekey(input)`; validate stable device material once and each prekey once, preserving exception order. |
| R5 | **Optional** | `media.service.ts:63-145,178-277,247-255,320-363` | `initiate()`/`finalize()` and `storeAndScan()` duplicate policy checks, HEAD comparison, scan outcome, and ready/quarantine transitions. The `VirusScannerException` catch is dead because `scanWithHash()` already converts it. | Extract `assertUploadPolicy()`, `verifyStoredObject()`, and `commitScanOutcome()`; remove the dead catch. |
| R6 | **Optional** | `app.config.ts:130-164,604-617`, `media-object-key.factory.ts:4-32`, `postgres-media-object.repository.ts:31-74` | Allowed content types and extension map are two sources of truth. A custom allowed type without an extension fails late as `PersistenceException`/500. | Make one allowed-media policy own `{ contentType, extension }`; derive config and inject the policy into `MediaService` and `MediaObjectKeyFactory`; fail fast at boot. |
| R7 | **Optional** | `clamav-virus.scanner.ts:81-112` | INSTREAM response accumulates until NUL; timeouts bound duration but not bytes. | Cap accumulated bytes in the adapter and fail as `VirusScannerException` when exceeded. |
| R8 | **Optional** | `s3-object.store.ts:30-46`, `ports/object-store.ts:21-35`, `media.module.ts:21-29` | `S3ObjectStore` has sockets/agents but no disposal; `MediaModule.dispose()` only unbinds. | Add optional `dispose()` to `ObjectStore`, call `client.destroy()`, and invoke it before `unbindAll()`. |
| R9 | **Optional** | `application.ts:51-62,105-108`, `docs.router.ts:20-32` | `DOCS_ENABLED=true` disables CSP for the entire API, not just Scalar routes. | Keep global CSP and add a router-local `helmet` override for `/docs` and `/openapi.json`. |
| R10 | **Consider** | `metrics.router.ts:38-63` | Metrics 401 hand-builds the JSON envelope outside `ApiResponse`. | Covered by A9: inject `ApiResponse` and call `fail()` while preserving headers. |
| R11 | **Consider** | `rate-limit.ts:58-133` | Six limiter subclasses differ only in options; shallow abstraction. | Bind one `RedisRateLimiter` with named option objects; keep symbols, prefixes, and messages stable so buckets do not reset. |
| R12 | **Consider** | `request-logger.ts:19-22` | Ignore predicate compares raw `req.url`, so `/metrics?from=...` is logged. | Compare parsed pathname. |
| R13 | **Consider** | `docker-compose.yml:24,60-67,98-113,117` | Local images are unpinned and MinIO/coturn have default credentials. | Pin images to versions/digests; keep local defaults documented as development-only. |

## 5. Architecture after the refactor

The refactor deepens the following modules and seams. The vocabulary is intentional: a **module**
owns a concept; a deep **interface** hides implementation detail; a **seam** is the single place a
behavior can be tested; an **adapter** owns an external system; **leverage** is the number of future
changes simplified; **locality** is how few files a reader must open to understand a concept.

| Seam | Owns | Replaces | Leverage |
|---|---|---|---|
| `Environment` + `readInteger`/`readPositiveInteger`/`readCsv` | Environment parsing and named config inputs | Positional `AppConfig` constructors and duplicate parsers | Adding/validating config touches one locality |
| `NotificationConfig` | Provider, VAPID, encrypted handles, relay limits | Feature-specific validation inside `AppConfig` | Notification config tests stop depending on 12 positional args |
| `NotificationPayloadCodec` | Event → outbox payload → delivery | `Record<string, unknown>` plus repeated `event.type`/`row.type` branches | One test surface for IDs-only privacy invariant |
| `TargetHandleAdapter` | Reading web/opaque stored handles | Web Push codec applied to every handle | Non-web targets cannot silently become dead rows |
| `WebPushClient` | Process-global `web-push` state and VAPID setup | Module mocking in unit tests | Injectable adapter; no `vi.resetModules` hack |
| `MessagesRouteRegistrar` | Route policy composition | 37 repeated middleware stacks | Auth/verified/limit behavior visible in one place |
| `PrincipalReader` | Defensive principal assertion | Six `requireUser` copies | One web-layer seam |
| `MessageSendCoordinator` | Shared send guard/create/finish pipeline | Three copy-paste pipelines and 14 dependencies | Higher module depth; focused unit tests |
| `MembershipAdmission` + `softDeleteWithCleanup` | Transactional message-write invariants | Duplicated repository methods and sequential cleanup | Fewer partial-write states |
| `RepeatableCleanupWorker` | BullMQ lifecycle and scheduling | Two near-identical workers | One adapter for timers, `isRunning`, and `close` |
| `MentionInboxPresenter` | Mention pagination and presentation | Controller-local slicing | Presentation locality |
| `PasswordResetClaim` / `MfaChallengeAdapter` | Atomic single-use consumption | Multi-step consume flows | Concurrency-testable auth seams |
| `OpenApiRequestContract.bodyRequired` | Optional request bodies | Hardcoded `required: true` | Docs match runtime |
| `CanonicalRoutePath` | Stable route label at match time | Late `req.baseUrl`/`req.route` reconstruction | Correct metric cardinality |
| `ApplicationLifecycle` | Rollback and all-settled disposal | Sequential configure/dispose | Failure paths cannot leak resources |
| `E2eeRegistryRepository` bulk methods | Per-device prekey counts | N+1 service loop | One query and stable listing response |
| `MediaUploadPolicy` / `MediaScanCommitter` | Upload policy, HEAD verification, scan transitions | Two duplicated upload flows | Parity between presigned and direct upload |
| `ObjectStore.dispose()` / ClamAV byte cap | Adapter resource bounds, including `MEDIA_CLAMAV_MAX_RESPONSE_BYTES` | Missing disposal and unbounded buffering | Shutdown safety and bounded memory |
| `ModuleErrorCatalog` | Module-owned error definitions | Cross-module core catch-all | Errors live with their concepts; mapper remains central |
| Canonical UUID inputs | Lowercase normalization of message ids | Raw `z.uuid()` for message and mark-read ids | Callers cannot create case-distinct references to the same row |
| Notification startup drain | Worker-first `configure()` before backlog requeue and relay start | Untested startup ordering with a seeded outbox | Queued work can drain immediately without changing outbox statuses |

The cross-module reader ports in `core/notifications/` and the one-line queue-name constant survive
the deletion test: removing them would relocate complexity or violate an existing spec. They are
not shallow-debt candidates.

## 6. Intentional behavior changes

These findings require more than a structural move. They are included because the human partner
asked for all problems to be solved. Each must be pinned by a test in the linked plan.

| ID | Change | Why |
|---|---|---|
| N1 | Non-web handles under `webpush` are rejected at registration with `400 UNSUPPORTED_HANDLE` instead of becoming `dead` rows. | Removes silent misrouting without adding a provider registry. |
| N10 | Notification `configure()` starts the delivery worker before draining pending outbox rows and starts the relay only after the drain. | Queued work can drain immediately without adding statuses or a migration. |
| M9 | Message and mark-read ids are normalized to lowercase through the canonical UUID schema. | Stored UUIDs are lowercase; mixed-case input previously produced case-distinct references. |
| A1/A2/A3 | Token and MFA single-use checks become atomic and validation schemas match runtime. | Security invariants; needs concurrency tests. |
| A5/A6 | OpenAPI contracts are corrected to match runtime; `bodyRequired` affects docs only. | Correct public documentation without changing JSON responses. |
| A8 | Protected MFA route middleware order is made explicit only after current error precedence is pinned by tests. | Avoid security-adjacent regressions. |
| A10 | Invalid fractional integer config values are rejected at boot. | Correct validation; requires `.env.example` and README wording check. |
| R1 | Failed initialization rolls back and `stop()` disposes all resources even when one disposal fails. | Correct failure-path behavior. |
| R2 | Metrics route labels are captured at match time. | Correct observability labels. |
| R3 | Device listing gains pagination with a documented default cap and `meta.pagination`. | Removes unbounded response; additive query parameters. |
| R6 | Unsupported allowed media types fail at boot rather than at first create. | Moves error to the correct boundary. |
| R7 | Oversized ClamAV INSTREAM responses fail as `VirusScannerException` above `MEDIA_CLAMAV_MAX_RESPONSE_BYTES` (default `65536`). | Bounds memory with a documented, configurable limit. |
| R9 | Docs enablement no longer disables CSP globally. | Correct security scope. |
| R13 | Local Compose images for PgBouncer, MinIO, coturn, and ClamAV are pinned; default credentials are documented as development-only. | Reproducible local setup without changing environment contracts. |

Everything else is a pure refactor: existing tests must pass unchanged.

## 7. Superseded prior decisions

- Web Push design §6 states that `WebPushNotificationSender` initializes VAPID once in its
  constructor via `setVapidDetails`. This design supersedes that sentence: `WebPushClient` owns that
  call so the adapter can be injected. The IDs-only payload, no-provider-registry, no-claim-state,
  no-new-status, and no-migration decisions remain unchanged.
- Web Push plan Task 1 supplies a 12-argument `NotificationConfig` constructor. This design
  supersedes that constructor shape with a typed options object; all environment variable names and
  defaults remain unchanged.
- Foundation spec §6.4's cross-module notification reader ports and Web Push spec §9's shared queue
  name constant are preserved, not re-litigated.

### Delivered implementation notes

- `ErrorMapper` seeds only genuinely shared core/auth statuses. Message, E2EE, media, and
  notification catalogs register their own statuses once when `Application` is constructed;
  `UNSUPPORTED_HANDLE` is a public `400` code.
- M9 normalizes message and mark-read UUIDs to lowercase with the same canonical schema used by
  chat ids, without changing stored values or response shapes.
- Notification `configure()` starts the delivery worker, drains pending outbox rows, then starts
  the relay. Disposal stops the relay before closing the worker and queue.
- Local Compose images are pinned to `edoburu/pgbouncer:v1.24.1-p1`,
  `bitnamilegacy/minio:2025.7.23-debian-12-r5`, `coturn/coturn:4.6.2`, and
  `clamav/clamav:1.4.7`; utility images remain floating and default credentials are explicitly
  development-only. The PgBouncer image is retained because the replacement repository does not
  honor this Compose file's `DB_HOST`/`POOL_MODE` contract.
- ClamAV buffering is bounded by `MEDIA_CLAMAV_MAX_RESPONSE_BYTES`, documented in `README.md` and
  `.env.example` with a default of `65536`.

## 8. Verification strategy

Every implementation task must follow this order:

1. Add or update characterization tests before production code when behavior is meant to remain
   unchanged; add explicit regression tests first when fixing a defect.
2. Run the narrow test file and observe the expected failure or pass.
3. Apply the minimal implementation.
4. Run the narrow test, then `npm run typecheck` and `npm run lint`.
5. Run the affected integration tests, including one success and one error path for HTTP/auth/error
   or database changes.
6. Commit the task as one logical change with an imperative message; separate refactors from
   behavior fixes even when they are in the same stage.
7. At stage boundaries run `npm run verify` and `npm run db:check`. If a migration is required,
   generate it with `npm run db:generate` and review the SQL; no applied migration is edited.
8. Final stage: start the app, smoke-test touched endpoints, verify lockout headers and reset-token
   behavior, stop processes, remove temporary users, and confirm a clean working tree.

No new dependencies may be added; any test-only workaround that relies on Vitest module-registry
resets must be replaced by an injected seam.

## 9. Acceptance criteria

- Every row in §4 has a task in the linked plan whose tests name the finding ID.
- No `as never` remains in notification tests; auth/core unit tests no longer need whole-config
  casts solely to satisfy positional constructors.
- `npm run verify`, `npm run db:check`, and OpenAPI operation/error-code checks pass at each stage.
- Metrics labels for nested routes are stable, health readiness remains cached, and shutdown
  disposes all configured modules and providers even on partial failure.
- Auth concurrency tests prove single-use password reset and MFA challenge consumption.
- No new dependencies, no committed secrets, and no changes to `.env` or other local-only files.
