# Design — group CRUD (Phase 3.1)

Status: approved and implemented on 2026-11-21; see docs/superpowers/plans/2026-11-21-group-crud.md.

## 1. Context and intent

Phase 2.8 (per-chat chat search) is merged locally. The next roadmap item in
`plan.md` is Phase 3.1: “Group CRUD — create, delete, leave, membership, group
size limits”. The messaging schema already reserves `chats.type = 'group'`, a
1–128 character `title`, `chat_members.role`, and a `left_at` column, but there
is no group service, no group routes, and no size-limit configuration.

Success means:

- a verified user can create a group with a title and an initial member list,
  add/remove members, leave, and (as owner) delete the group;
- membership is soft on exit: `left_at` is set, the row is reactivated on
  re-add, and left members are invisible to all membership reads;
- the group size cap is configurable through `GROUP_MAX_MEMBERS` (default 256),
  includes the owner, counts only active members, and is race-safe;
- owner-only operations and owner-exit restrictions are enforced;
- no existing auth, E2EE, privacy, messaging, error, or response-envelope
  invariant regresses; no schema migration is needed.

## 2. Goals

- Add a dedicated `GroupService` in the messages logic layer plus a request-scoped
  `GroupController` and six documented routes under `/api/chats`.
- Extend the chat and chat-member repository ports with group-specific,
  transactional operations; keep Drizzle types inside `data/`.
- Resolve member references as either UUIDs or usernames through existing core
  ports, with all-or-nothing validation.
- Give `left_at` real semantics across every membership read path.
- Add `GROUP_MAX_MEMBERS` to application configuration and documentation.
- Cover rules, persistence, HTTP behavior, and the soft-leave sweep with unit
  and integration tests plus a live smoke test.

## 3. Confirmed decisions

1. **Scope:** creator-managed membership. The owner adds and removes members;
   admin promotion, roles beyond owner/member, and permission matrices stay in
   Phase 3.2.
2. **Removal semantics:** soft leave, hard delete. Leaving and owner removal set
   `left_at`; deleting a group hard-deletes the chat and relies on existing FKs
   to cascade members, messages, and mentions.
3. **Size limit:** `GROUP_MAX_MEMBERS` environment value, default 256, enforced
   at creation and on add; the owner counts toward the cap; a full group returns
   `409 GROUP_FULL`.
4. **Endpoint surface:** extend the existing messages router at `/api/chats`;
   no `/api/groups` namespace and no new module.
5. **Member identity:** accept both UUIDs and usernames in the same array.
6. **Handle rules:** a handle is a username, with or without a leading `@`,
   case-insensitive, resolved through core's `UsernameReader`. Display names
   and emails are not accepted (non-unique / PII). Unknown values are rejected
   in one `400 VALIDATION_ERROR` with `details.invalidMembers`.
7. **Owner exit:** the owner cannot leave and cannot be removed; the only exit
   is deleting the group (`409 OWNER_CANNOT_LEAVE`). Ownership transfer is out
   of scope.
8. **Rejoin:** only the owner can re-add a former member; the existing row is
   reactivated by clearing `left_at`. There is no self-join endpoint.
9. **Blocks:** reject a candidate only when a block exists between that
   candidate and the owner (either direction). Blocks with other members do
   not veto admission; message-time checks are unchanged.
10. **Structure:** a dedicated `GroupService` in the messages module, with
    extended repository ports. `ChatService` changes only for shared
    membership-read correctness.
11. **API surface:** six routes, batch member resolution, full active member
    list returned by list/add, owner-only writes, `ApiResponse` envelope
    throughout.
12. **Service/persistence:** race-safe capacity check via a transactional row
    lock in the repository; active-only membership reads; two new public error
    codes.
13. **HTTP/docs:** `GroupController` plus an extracted `ChatViewPresenter`,
    documented contracts, shared rate limiter, README/`.env.example`/OpenAPI
    updates, and no migration.
14. **Verification:** unit + integration tests, `npm run verify`,
    `npm run db:check`, and a live smoke with cleanup.

## 4. Non-goals

- Admin roles, promotion/demotion, and permission matrices (Phase 3.2).
- Channels, invite links, discovery, and public join (Phase 3.3).
- Ownership transfer, group avatars, member pagination, and group-specific
  notifications.
- Database-level size constraints or new tables/columns/migrations.
- Changing direct/secret chat creation or message send semantics.

## 5. Architecture overview

```text
POST /api/chats/group | GET|POST /api/chats/:chatId/members
POST /api/chats/:chatId/leave | DELETE /api/chats/:chatId...
  -> MessagesRouter (request scope, bearer auth, verified email, rate limit on writes)
  -> GroupController (Zod parse, req.user, ApiResponse)
       -> GroupService
            -> ChatRepository.createGroup / findById / delete
            -> ChatMemberRepository.find / countActive / addMany / softLeave / listByChat
            -> ChatService.view (shared ChatView hydration)
            -> core UsernameReader, UserSummaryReader, UserBlockReader
            -> AppConfig.groups.maxMembers
```

`GroupService` and the port changes live in the messages logic layer; Express
types and HTTP statuses stay in `web/`; domain errors carry no status. New
bindings: `MESSAGES_TYPES.GroupService`, `MESSAGES_TYPES.GroupController`, and
`MESSAGES_TYPES.ChatViewPresenter`. `ChatService` is already bound and may be
injected into `GroupService` (it has no dependency on groups).

## 6. Data model (existing schema, no migration)

`chats` already has `id`, `type` (`direct|secret|group|channel`), nullable
`title` with a 1–128 character check, nullable `direct_key`, `created_by`, and
timestamps. `chats_shape_check` requires groups to have a title and no direct
key, so group creation sets `type: 'group'`, `title`, `directKey: null`, and
`createdBy: ownerId`.

`chat_members` has primary key `(chat_id, user_id)`, `role`
(`member|admin|owner`), `joined_at`, `left_at`, and per-user read/mute/timer
fields. Rejoin must therefore upsert the existing row instead of inserting a
new one. `created_by` uses `ON DELETE SET NULL`, but group deletion removes the
chat row and cascades membership, so no orphan owner reference remains.

## 7. GroupService behavior

`GroupService` is bound once in the messages container; all methods are called
with the authenticated user's id from the controller.

- `createGroup(ownerId, title, references): Promise<ChatView>`
  1. Resolve references (see §9); reject unknown/blocked values.
  2. Enforce `1 + resolved.length <= maxMembers`, otherwise `GROUP_FULL`.
  3. `ChatRepository.createGroup(input, ownerId, resolved)` inserts the chat,
     the owner with `role: 'owner'`, and members with `role: 'member'` in one
     transaction.
  4. Return a `ChatView` for the owner (same shape as chat list responses) by
     calling `ChatService.view(chatRecord, ownerId)`. `ChatService.toView` is
     renamed to a public `view(chat, viewerId)` and keeps its existing
     hydration (active memberships, summaries, unread count, mute) so both
     services produce identical chat views.
- `listMembers(viewerId, chatId): Promise<GroupMemberView[]>`
  — require group, require active membership, return active members with user
  summaries from `UserSummaryReader.findSummaries`.
- `addMembers(ownerId, chatId, references): Promise<GroupMemberView[]>`
  — require group and owner, resolve references, call
  `ChatMemberRepository.addMany(chatId, entries, maxMembers)`; if it reports
  `full`, throw `GROUP_FULL` with no writes; return the full active list.
- `removeMember(ownerId, chatId, userId): Promise<void>`
  — require group and owner; reject the owner with `OWNER_CANNOT_LEAVE`;
  require an active target (otherwise `404`); call `softLeave`.
- `leave(chatId, userId): Promise<void>`
  — require group; reject the owner; require an active membership; call
  `softLeave`.
- `deleteGroup(ownerId, chatId): Promise<void>`
  — require group and owner; call `ChatRepository.delete`.

Private helpers: `requireGroup(chatId)` throws `NotFoundException` when the chat
is missing or is not `type='group'`; `requireOwner(chatId, userId)` throws
`ForbiddenException` unless the caller's active membership has `role='owner'`;
`requireActive(chatId, userId)` throws `NotFoundException` for a missing or
left membership.

## 8. Repository port changes

New `ChatRepository` method:

```ts
createGroup(
  input: CreateChatInput,
  ownerId: string,
  memberIds: readonly string[],
): Promise<ChatRecord>;
```

Implemented in `PostgresChatRepository` as one transaction: insert the chat,
insert owner (`role: 'owner'`) and deduplicated members (`role: 'member'`),
reusing existing `PersistenceException`/`UniqueConstraintException` wrapping.

New `ChatMemberRepository` methods:

```ts
countActive(chatId: string): Promise<number>;
softLeave(chatId: string, userId: string, at: Date): Promise<boolean>;
reactivate(chatId: string, userId: string): Promise<ChatMemberRecord>;
addMany(
  chatId: string,
  userIds: readonly string[],
  maxMembers: number,
): Promise<{ added: ChatMemberRecord[]; full: boolean }>;
```

`softLeave` updates `left_at` only when it is currently null. `reactivate`
upserts on `(chat_id, user_id)`, clearing `left_at`, resetting `joined_at`, and
leaving role, read watermark, mute, and self-destruct fields intact.

`addMany` runs in one transaction: `SELECT id FROM chats WHERE id = $1 FOR UPDATE`
serializes concurrent adds for the same chat; load active ids and count; if
active count plus genuinely new ids exceeds `maxMembers`, return `{ added: [],
full: true }` without writing; otherwise reactivate left rows and insert new
rows with `role: 'member'`, returning the affected records. Row locks are
transaction-scoped, so they remain safe under PgBouncer transaction pooling.
No advisory locks or session `SET`s.

`find` stays raw so reactivation can see left rows. `listByChat` and
`listByChats` add `isNull(chatMembers.leftAt)`; `ChatRepository.listByUser`
adds the same predicate to its join. The existing hard-delete `remove` method
remains as a low-level test/back-compat operation; group flows use `softLeave`.

## 9. Member reference resolution

Input values are trimmed strings. A value matching the UUID format is treated
as a user id and verified in a single `UserSummaryReader.findSummaries` batch.
Otherwise the value must match `^@?[a-z][a-z0-9_]{4,31}$` after lowercasing and
stripping one leading `@`, and is resolved through `UsernameReader.findByUsername`.
Duplicates (after resolution) are collapsed; the owner is silently excluded.
Every unresolved or malformed value is collected and rejected together as
`BadRequestException('Invalid group members', { details: { invalidMembers: [...] } })`.
For each resolved candidate, `UserBlockReader.isBlockedBetween(ownerId,
candidateId)` is checked; a block raises the existing `UserBlockedException`
(`403 USER_BLOCKED`). No writes happen before all resolution and block checks
pass.

## 10. Configuration and errors

`AppConfig` gains `readonly groups: GroupConfig`, where `GroupConfig` validates
a positive integer `GROUP_MAX_MEMBERS` read through `EnvironmentReader` with
default `256`. No other file reads the environment. New public error codes:

| Situation | Status / code |
| --- | --- |
| Creation or add would exceed the cap | `409 GROUP_FULL` |
| Owner tries to leave or be removed | `409 OWNER_CANNOT_LEAVE` |

Both get a class in `core/errors/domain.error.ts` and an entry in
`STATUS_BY_DOMAIN_CODE` in `ErrorMapper`. The OpenAPI error schema derives its
enum from `ErrorCode`, so both codes are documented with no separate component
edit. Existing codes cover the rest: `401 UNAUTHORIZED`, `403 EMAIL_NOT_VERIFIED`,
`403 FORBIDDEN` (non-owner), `403 USER_BLOCKED`, `403 NOT_CHAT_MEMBER`,
`404 NOT_FOUND` (missing/non-group/left target), `400 VALIDATION_ERROR`, and
`429 RATE_LIMITED`.

## 11. HTTP contract

| Method | Path | Actor | Success |
| --- | --- | --- | --- |
| `POST` | `/api/chats/group` | Any verified user | `201` + chat view |
| `GET` | `/api/chats/:chatId/members` | Active member | `200` + active member list |
| `POST` | `/api/chats/:chatId/members` | Owner | `200` + active member list |
| `DELETE` | `/api/chats/:chatId/members/:userId` | Owner | `204` |
| `POST` | `/api/chats/:chatId/leave` | Active non-owner | `204` |
| `DELETE` | `/api/chats/:chatId` | Owner | `204` |

Zod schemas in `message.schemas.ts` are shared by validation and docs:
`createGroupSchema` = `{ title: string trimmed 1–128, members?: memberRef[] max
256 default [] }`; `addGroupMembersSchema` = `{ members: memberRef[] min 1 max
256 }`; `memberParamsSchema` extends `chatParamsSchema` with `userId` (`z.uuid()`).
The runtime cap is the config value, not the Zod maximum.

`GroupController` uses `ApiResponse.created/list/noContent` and an extracted
`ChatViewPresenter` (moved from `ChatController.present` and injected into both
controllers). A member view is `{ userId, username, displayName, avatarKey,
role, joinedAt }`. All six routes use bearer auth and verified email; the five
writes use the shared `MessagesRateLimiter`; all use `DocumentedRouter` with
operationIds `chats.createGroup`, `chats.listGroupMembers`,
`chats.addGroupMembers`, `chats.removeGroupMember`, `chats.leaveGroup`, and
`chats.deleteGroup`, reusing `successEnvelope` and `apiErrorResponseSchema`.

## 12. Soft-leave correctness sweep

- `ChatMemberRepository.listByChat` and `listByChats` filter `left_at IS NULL`;
  `ChatRepository.listByUser` filters the join the same way.
- `MessagingPolicy.requireMember` rejects a membership with non-null `leftAt`;
  `assertChatUnblocked`, read receipts, message hydration, and mentions inherit
  active-only lists. `MentionService.sync` keeps its explicit filter as defense
  in depth.
- Update the `ChatMemberRecord` comment: `leftAt` is now live, not reserved.
- No schema change; `npm run db:check` must stay clean.

## 13. Tests

1. **Unit** `tests/unit/group.service.test.ts` with mocked ports: UUID vs
   `@username` resolution, dedupe and owner exclusion, malformed/unknown values
   in `details.invalidMembers`, block rejection, cap enforcement with a small
   injected config, owner/non-owner rules, and no-write-on-failure.
2. **Integration** `tests/integration/messages/groups.test.ts`: create with mixed
   ID/handle inputs; 400/401/403/404/409 paths; add → leave → re-add
   reactivation; member list excludes left rows; soft-left user cannot post,
   search, or mention and rejoin restores access; owner cannot leave or be
   removed; delete cascades and drops the group from chat lists. Add a
   `createGroup` helper to `MessagingApiFixture`.
3. **Repository** tests extended for `countActive`, `softLeave`, `reactivate`,
   `addMany` full/no-write behavior, and active-only reads.
4. **Verification** `npm run verify`, `npm run db:check`, and a live smoke of one
   success and one error path with temporary users and full cleanup. Do not run
   multiple Vitest processes concurrently (shared test database). Pre-existing
   lint errors in `tests/unit/is-prime.test.ts` and the existing
   `self-destruct-timer.ts` warning are reported, not silently fixed.

## 14. Documentation and handoff

- `README.md`: document the six routes, `GROUP_MAX_MEMBERS`, soft-leave/rejoin
  behavior, and owner-only operations.
- `.env.example`: add `GROUP_MAX_MEMBERS=256`.
- OpenAPI: the six route contracts and the `ErrorCode`-derived error enum; no
  change to `openapi.schemas.ts` is needed.
- `plan.md`: mark Phase 3.1 done after verification; keep it untracked/gitignored.
- Do not push anything without an explicit request.

## 15. Review focus and known risks

- Owner is always `role='owner'` and counts toward the cap; no group can become
  unmanaged or exceed the cap, including concurrent adds.
- `left_at` is honored by every membership read, and rejoin reuses the same row.
- Failure paths never partially create a group or partially add members.
- No migration, no new module, no change to direct/secret chat behavior.
- Known risk (pre-existing, unchanged): `MessagingPolicy.assertChatUnblocked`
  performs one block lookup per other member on every message send. In a
  256-member group that is expensive; a batched block check should be considered
  separately. Not part of Phase 3.1.
- Rejoin resets `joined_at` but preserves the read watermark, mute, and timer,
  so messages sent while away remain unread without wiping user preferences.
- Membership writes deliberately do not bump `chats.updated_at`, so chat-list
  ordering is unchanged by add/leave; only group creation affects it.
- OperationIds use the `chats.*` prefix to match the `/api/chats` router and the
  majority of existing message contracts (a minor correction from the verbal
  design's `messages.*` placeholder).
