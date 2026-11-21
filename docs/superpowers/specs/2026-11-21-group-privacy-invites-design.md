# Design — group privacy and invite links (Phase 3.3)

Status: design approved in conversation on 2026-11-21; this document is the
implementation authority pending the user's written-spec review.

## 1. Context and intent

Phase 3.1 delivered group CRUD and Phase 3.2 delivered fixed admin roles and
owner-only promotion/demotion. The next roadmap item in `plan.md` is Phase 3.3:
“Group privacy (public/private), invite links”. Global public-group search is a
separate Phase 7.1 item.

Today `chats` has no visibility attribute and there is no invite mechanism;
membership is owner-managed through UUID/username references. The feature doc
lists group privacy under groups and invite links under channels, while the
roadmap explicitly pairs both with groups in Phase 3.3.

Success means:

- a new group has `private` visibility by default and its owner can switch it to
  `public` or back;
- the flag is exposed in `ChatView` for later consumption by discovery, but has
  no other behavior in this phase;
- one durable, reusable invite link per group can be issued, rotated, or revoked
  by the owner;
- only a SHA-256 hash of the active token is stored in the invite table; the raw
  URL is returned once on issue/rotation;
- a verified user with a valid link joins immediately, subject to the existing
  owner block check and `GROUP_MAX_MEMBERS` capacity rule;
- no channels, discovery/search, self-join by id, join-approval queue, config,
  or direct/secret-chat behavior changes.

## 2. Goals

- Add a `GroupInviteService` and `GroupInviteRepository` port in the messages
  module, following the Phase 3.2 dedicated-service pattern.
- Add one migration for `chats.visibility` and a one-row-per-group invite table.
- Add owner-only visibility and invite-management routes plus a redeem route
  under the existing `/api/chats` router.
- Reuse the existing transactional membership admission path for redemption.
- Add two public error codes and document all routes with `DocumentedRouter`.
- Cover the lifecycle with unit, repository, and integration tests; update the
  README; run the full verification suite and a live HTTP smoke.

## 3. Confirmed decisions

1. **Scope:** groups only. Channels, discovery/search, self-join by group id,
   join requests, and the profile-level “who can add users to groups” setting
   are out of scope.
2. **Visibility semantics:** `public` is metadata only in Phase 3.3. It is
   stored, exposed in `ChatView`, and owner-mutable; it does not change who can
   read, join, or discover the group yet. Phase 7.1 consumes it later.
3. **Default:** new groups are `private`; the owner can switch visibility at any
   time.
4. **Invite lifecycle:** exactly one active, reusable link per group. It has no
   expiry and no use count. `POST` issues it on first use and rotates it on
   later use; `DELETE` revokes it idempotently. Rotation or revocation
   invalidates every previously shared copy immediately.
5. **Management authority:** owner only. Admins do not gain invite or visibility
   powers; their fixed message-moderation role is unchanged.
6. **Token storage:** generate `randomBytes(24).toString('base64url')`, store
   only its SHA-256 hex digest plus a 4-character raw-token hint. The raw URL is
   returned once by `POST`; `GET` returns metadata and the hint only. Losing the
   raw link requires rotation. No token encryption or new key is introduced.
7. **Pasted links:** a user may paste the raw URL into a cloud chat message.
   Those copies are ordinary user content in `messages.body` and are not a
   reason to store the authoritative capability in plaintext as well.
8. **Join behavior:** redemption adds or reactivates the redeemer as `member`
   immediately. An active member gets an idempotent no-op; a soft-left member is
   reactivated by the existing path that preserves read/mute fields. Owner block
   checks and `GROUP_MAX_MEMBERS` still apply. There is no approval queue.
9. **URL:** `${APP_ORIGIN}/invite/{token}` using the existing config value. No
   new environment variable, config class, or `.env.example` change.
10. **Structure:** extend the messages module; no new module and no `/api/groups`
    namespace. All routes remain under `/api/chats`.
11. **Migration:** generated as the next numbered migration after `0024`,
    reviewed as SQL, and applied with `npm run db:migrate`. No applied migration
    is edited.
12. **Indexing:** no new index yet; there is no current query predicate on
    visibility. Phase 7.1 can add and measure one when search is implemented.
13. **Errors:** add `GROUP_INVITE_NOT_FOUND` (404) for owner reads of a missing
    invite and `GROUP_INVITE_INVALID` (404) for any redemption token that is
    unknown, revoked, or rotated. Existing `FORBIDDEN`, `USER_BLOCKED`,
    `GROUP_FULL`, and validation errors are reused.
14. **Verification:** type check, lint, build, Drizzle drift check, full Vitest
    suite, and a live smoke with cleanup.

## 4. Non-goals

- Channels, channel invites, and channel privacy.
- Public-group listing/search, previews, or join-by-id.
- Join requests, approvals, invitations by email, or per-user invite limits.
- Expiring or multi-use invite links; raw-link recovery without rotation.
- Ownership transfer, group avatars, member pagination, or group notifications.
- New configuration, `.env.example` changes, or changes to direct/secret chats.
- A visibility index without a query that needs it.

## 5. Architecture overview

```text
PATCH /api/chats/:chatId/visibility
GET|POST|DELETE /api/chats/:chatId/invite
POST /api/chats/invite/:token/join
  -> MessagesRouter (request scope, bearer auth, verified email, rate limit on writes)
  -> GroupController (Zod parse, req.user, ApiResponse)
       -> GroupService.setVisibility
       -> GroupInviteService.get / issue / revoke / redeem
            -> GroupInviteRepository (Drizzle group_invites)
            -> MessagingPolicy.requireGroupOwner / assertPairUnblocked
            -> ChatRepository.findById / setVisibility
            -> ChatMemberRepository.addMany (existing transactional admission)
            -> ChatService.view (ChatView with visibility)
            -> AppConfig.appOrigin and AppConfig.groups.maxMembers
```

`GroupInviteService` is bound once in the messages container. The controller is
request-scoped and resolved from `req.container`. Literal `/invite/...` routes
are registered before `/:chatId/...` routes to avoid shadowing.

`MessagingPolicy` gains one shared `requireGroupOwner(chatId, userId)` method.
`GroupService` delegates its existing owner checks to that method, and
`GroupInviteService` uses the same method; owner authorization is not duplicated.

## 6. Data model

### 6.1 `chats.visibility`

Add `visibility: text('visibility').notNull().default('private')` with an
explicit `chats_visibility_check` allowing only `private` and `public`. Existing
rows become private. Direct and secret chats keep the column but it is only
surfaced for group views in this phase.

### 6.2 `group_invites`

One row per group, cascade-deleted with the chat:

| Column       | Type                    | Notes                                      |
| ------------ | ----------------------- | ------------------------------------------ |
| `chat_id`    | `uuid` PK, FK           | `onDelete: 'cascade'` to `chats.id`        |
| `token_hash` | `text` not null, unique | 64 lowercase hex SHA-256 characters        |
| `token_hint` | `text` not null         | Last 4 raw-token characters, display only  |
| `created_by` | `uuid`, FK              | `onDelete: 'set null'` to `users.id`       |
| `created_at` | `timestamptz` not null  | Default now                                |
| `updated_at` | `timestamptz` not null  | Default now; set on rotation                |

Explicit names: `group_invites_pkey`, `group_invites_token_hash_unique`,
`group_invites_token_hint_check`, `group_invites_token_hash_check`. There is no
`expires_at`, `revoked_at`, or usage counter. Revoke deletes the row; rotation
replaces `token_hash`, `token_hint`, and `updated_at`.

Drizzle types stay inside the data layer; the repository maps rows to a
`GroupInviteRecord` domain entity. Unique violations are wrapped through the
existing `PostgresErrorInspector`/`UniqueConstraintException` path.

## 7. Components and ports

### 7.1 `GroupInviteTokenFactory`

An injectable class in messages logic using `node:crypto`:

- `generate(): { token: string; tokenHash: string; tokenHint: string }`
- token is base64url from 24 random bytes;
- hash is `createHash('sha256').update(token).digest('hex')`;
- hint is the last four characters of the raw token.

No module-level helper functions and no logging of raw tokens.

### 7.2 `GroupInviteRepository` port

```ts
findByChatId(chatId: string): Promise<GroupInviteRecord | null>;
findByTokenHash(tokenHash: string): Promise<GroupInviteRecord | null>;
upsert(input: {
  chatId: string;
  createdById: string;
  tokenHash: string;
  tokenHint: string;
}): Promise<GroupInviteRecord>;
delete(chatId: string): Promise<boolean>;
```

`upsert` persists the single row per chat. `delete` returning `false` is
acceptable and is treated as idempotent success by the service.

### 7.3 `ChatRepository` addition

```ts
setVisibility(chatId: string, visibility: GroupVisibility): Promise<ChatRecord>;
```

Returns the updated row so `ChatService.view` can hydrate the response.

### 7.4 `GroupService`

Add:

```ts
setVisibility(ownerId: string, chatId: string, visibility: GroupVisibility): Promise<ChatView>;
```

It requires the group and owner through `MessagingPolicy`, calls
`ChatRepository.setVisibility`, and returns `ChatService.view`.

### 7.5 `GroupInviteService`

- `get(viewerId, chatId): Promise<GroupInviteView>` — owner only; 404 when no
  invite row exists.
- `issue(viewerId, chatId): Promise<GroupInviteIssueResult>` — owner only;
  creates or rotates; returns `{ invite, token, url, rotated }`.
- `revoke(viewerId, chatId): Promise<void>` — owner only; deletes the row and
  returns normally whether or not one existed.
- `redeem(userId, token): Promise<ChatView>` — hashes the token, looks up the
  invite, applies the checks in §8.5, and returns the updated chat view.

`GroupInviteView` contains `tokenHint`, `createdAt`, and `updatedAt`. The raw
`token` and `url` exist only in the `issue` result.

## 8. Behavior

### 8.1 Visibility

`createGroup` writes `visibility: 'private'`. `PATCH .../visibility` accepts only
`private` or `public`, is owner-only, and returns the updated `ChatView`. There
is no behavior change beyond the stored value and the view field in this phase.

### 8.2 Issue and rotate

`POST .../invite` generates a new token, hashes it, and upserts the invite row.
On first issue it returns `201` with `rotated: false`; on later calls it returns
`200` with `rotated: true`. The response includes the raw `url`, raw `token`,
hint, and timestamps. Because only the new hash is stored, the previous link
fails immediately.

### 8.3 Read

`GET .../invite` is owner-only and returns metadata plus the masked hint. It
never returns the raw token or URL. No active invite yields
`404 GROUP_INVITE_NOT_FOUND`.

### 8.4 Revoke

`DELETE .../invite` is owner-only, deletes the row, and returns `204` with no
body. Repeating it is a successful no-op. Group deletion relies on the FK cascade;
no explicit invite delete is needed.

### 8.5 Redeem

1. Hash the presented token and find the invite by hash. Missing, revoked, or
   rotated tokens all produce `404 GROUP_INVITE_INVALID` with no group detail.
2. Defensively require the referenced chat to be a group.
3. Resolve the current group owner and call
   `MessagingPolicy.assertPairUnblocked(ownerId, userId)`; a block yields
   existing `403 USER_BLOCKED`.
4. If the redeemer already has an active membership, return `ChatService.view`
   without writing.
5. Otherwise call `ChatMemberRepository.addMany(chatId, [userId], maxMembers)`.
   Its existing row lock remains the capacity authority; `full: true` yields
   existing `409 GROUP_FULL`. Left members are reactivated as `member` with
   read/mute fields preserved.
6. Return `ChatService.view(chat, userId)`.

The owner redeeming the link is an idempotent no-op because the owner already
has an active membership.

### 8.6 Owner authorization

All invite and visibility management calls use
`MessagingPolicy.requireGroupOwner`. A non-owner receives existing `403
FORBIDDEN`; a missing or non-group chat receives existing `404 NOT_FOUND`. The
token redeem endpoint does not expose owner-only operations.

## 9. Errors

| Situation                                      | Status / code                  |
| ---------------------------------------------- | ------------------------------ |
| Owner reads invite when none is active         | `404 GROUP_INVITE_NOT_FOUND`   |
| Unknown, revoked, or rotated redeem token      | `404 GROUP_INVITE_INVALID`     |
| Non-owner manages visibility or invite         | `403 FORBIDDEN`                |
| Redeemer blocked by the group owner            | `403 USER_BLOCKED`             |
| Group is at `GROUP_MAX_MEMBERS`                | `409 GROUP_FULL`               |
| Invalid visibility body                        | `400 VALIDATION_ERROR`         |

Token path validation is limited to a non-empty, bounded string. Any value that
passes that check but does not match an active hash, including a malformed-looking
token, returns `GROUP_INVITE_INVALID`; there is no distinct validation error for
token contents. New codes receive
classes in the domain error layer and entries in `ErrorMapper`; the shared
OpenAPI error enum derives from `ErrorCode` automatically.

## 10. HTTP contracts

All routes are registered through `DocumentedRouter` with `operationId`s:

| Method   | Path                                    | Operation id                  |
| -------- | --------------------------------------- | ----------------------------- |
| `PATCH`  | `/api/chats/:chatId/visibility`         | `chats.setVisibility`         |
| `GET`    | `/api/chats/:chatId/invite`             | `chats.getInvite`             |
| `POST`   | `/api/chats/:chatId/invite`             | `chats.issueInvite`           |
| `DELETE` | `/api/chats/:chatId/invite`             | `chats.revokeInvite`          |
| `POST`   | `/api/chats/invite/:token/join`         | `chats.joinByInvite`          |

Write routes use the shared `rl:messages:` limiter. Every response uses the
injected `ApiResponse` service and the documented success/error envelopes.
Redeem returns the same `ChatResponse` envelope as other chat views.

## 11. Testing

- Unit: token factory randomness/hash/hint; `GroupInviteService` issue, rotate,
  revoke, get, redeem, invalid token, block, capacity, active no-op, left-row
  reactivation; `GroupService.setVisibility` owner check; `ChatService.view`
  visibility mapping; `MessagingPolicy.requireGroupOwner`.
- Repository/integration: generated migration SQL reviewed; mapper preserves
  fields; unique-hash violation wrapping; owner flow (issue → get → redeem →
  rotate → old token invalid → revoke → new token invalid); non-owner `403`;
  `GROUP_FULL`; `USER_BLOCKED`; visibility patch and `ChatView.visibility`;
  direct/secret behavior unchanged; OpenAPI operation IDs.
- Verification: `npm run typecheck`, `npm run lint`, `npm run build`,
  `npm run db:check`, full Vitest, and a live HTTP smoke (health, OpenAPI route
  check, unauthenticated `401`, and one success plus one error path). The known
  pre-existing `is-prime.test.ts` lint errors and `self-destruct-timer.ts`
  warning may remain and must be reported, not silently fixed.

## 12. Documentation and operations

- README: add the five route rows, document the private default, owner-only
  management, metadata-only public flag, one rotating link with no expiry,
  hash-only storage/rotate-on-loss, and immediate join semantics.
- No `.env.example` change; `APP_ORIGIN` already exists.
- No migration is edited after application; `npm run db:generate` creates the
  next one, which is reviewed as SQL before `npm run db:migrate`.
- Live smoke creates no permanent fixtures; any temporary users are removed and
  the API process is stopped afterward.
