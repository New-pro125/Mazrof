# Design — channel privacy, invites, and forwarding attribution (Phase 3.5)

Status: design approved in conversation on 2026-11-23; this document is the
implementation authority pending the user's written-spec review.

## 1. Context and intent

Phases 3.3 and 3.4 delivered group privacy/invite links and broadcast channels.
The next roadmap item in `plan.md` is Phase 3.5: “Channel privacy, invite links,
forwarding to chats/groups.” The Phase 3.4 spec explicitly deferred all three
items, and the user chose to plan them together.

Today `chats.visibility` exists and is shown for channels, but `setVisibility`
and invite routes are group-only; channels are created `public` and subscribe is
open by chat id. `group_invites` already implements a hash-only, single-active-link
model for groups. `messages` already stores `forwarded_from_chat_id` and
`forwarded_from_message_id`, but the public message view has no stable source
label.

Success means:

- a verified user can create a public channel, subscribe by id, and switch the
  channel to `private` through the existing visibility route;
- private channels reject open subscription from non-members without disclosing
  that the channel exists, while existing active subscribers, admins, and the
  owner keep access;
- the owner can issue, read metadata for, rotate, and revoke one reusable channel
  invite link using the existing invite route family;
- a verified user with a valid channel invite joins immediately as `subscriber`,
  subject to the owner block check, with active membership as a no-op and
  soft-left membership reactivated;
- forwarding a channel message into a chat or group stores a stable snapshot of
  the source channel title on the forwarded copy;
- group, direct, secret, and previously documented channel contracts are not
  otherwise changed, and no new public error code or configuration value is
  introduced.

## 2. Goals

- Give `chats.visibility` real meaning for channel subscription while leaving
  group visibility as metadata for future discovery.
- Generalize the existing invite service, repository port, token factory, and
  controller handlers so one lifecycle serves groups and channels without new
  routes or public error codes.
- Add one nullable forward-attribution column to `messages` and surface it in the
  message record, repository input, presenter, and OpenAPI schema.
- Preserve the Phase 3.4 source-vs-target forwarding rules and existing
  role-based channel posting permissions.
- Add unit, repository, and HTTP coverage; update the README; run the full
  verification suite and a live HTTP smoke with cleanup.

## 3. Confirmed decisions

1. **Scope:** all three Phase 3.5 items together. Extend the messages module and
   its existing `/api/chats` routes; add no new module, namespace, config value,
   or `.env.example` change.
2. **Approach:** generalize existing patterns. Keep the physical `group_invites`
   table name to avoid a destructive rename migration; TypeScript symbols may be
   generalized to `ChatInvite*` in the same change that updates DI symbols,
   imports, and tests.
3. **Channel default:** new channels remain `public`. The owner may switch a
   channel to `private` and back with `PATCH /api/chats/:chatId/visibility`.
4. **Visibility meaning:** group `public` remains metadata only until discovery
   ships. Channel visibility controls open self-subscription only; it does not
   add discovery, search, previews, or join approvals.
5. **Private-channel subscription:** a non-member, including a soft-left former
   subscriber, receives `404 NOT_FOUND` from `POST /api/chats/:chatId/subscribe`.
   An active owner, admin, or subscriber gets the existing idempotent no-op.
   Existing active subscriptions are unaffected by switching to private.
6. **Invite lifecycle:** exactly one active, reusable link per group or channel.
   It has no expiry or use count. `POST .../invite` issues with `201` or rotates
   with `200`; `DELETE .../invite` revokes idempotently; rotation or revocation
   invalidates every earlier copy immediately.
7. **Invite management:** owner-only for both chat types. Admins gain no invite
   or visibility authority. The URL remains `${APP_ORIGIN}/invite/{token}` using
   the existing `APP_ORIGIN`; losing the raw link requires rotation.
8. **Invite storage:** keep the existing base64url token from 24 random bytes,
   the SHA-256 hex digest, and the four-character hint. The raw token and URL are
   returned only by `POST .../invite`; `GET` returns metadata and the hint only.
9. **Redemption:** a valid token adds or reactivates the redeemer as `member` for
   a group and `subscriber` for a channel. Active membership is a no-op;
   soft-left rows are reactivated with read, mute, and self-destruct fields
   preserved. The owner block check applies to both types. `GROUP_MAX_MEMBERS`
   remains group-only; channels stay uncapped.
10. **Public error codes:** keep `GROUP_INVITE_NOT_FOUND` and
    `GROUP_INVITE_INVALID` for compatibility, with documentation updated to say
    group or channel invite. Introduce no other public code in this phase.
11. **Forward attribution:** when the source chat is a channel, `MessageService`
    snapshots `chats.title` into the new `messages.forwarded_from_title` column
    at forward time. The presenter exposes it as `forwardedFromTitle`. Existing
    forwards and forwards from non-channel sources keep the field as `null`.
12. **Forward permissions:** unchanged from Phase 3.4. The source chat requires
    active membership and an unblocked conversation; the target chat requires
    active membership and `assertCanPost(..., null)`. A subscriber forwarding a
    channel post out is allowed; a subscriber forwarding into a channel remains
    a `403 CHANNEL_ADMIN_REQUIRED` error. Secret chats remain ineligible.
13. **Migration:** generate one new migration after `0026`, review it as SQL, and
    apply it with `npm run db:migrate`. Never edit an applied migration.
14. **Verification:** type check, build, Drizzle drift check, full Vitest suite,
    and a live HTTP smoke with cleanup. The known pre-existing
    `is-prime.test.ts` lint errors and `self-destruct-timer.ts` warning may
    remain and must be reported, not silently fixed.

## 4. Non-goals

- Join requests, approvals, invitations by email, expiry, use counts, or per-user
  invite limits.
- Public channel discovery, directory listing, previews, search, or visibility
  indexes without a query that needs them.
- Renaming the physical `group_invites` table, adding a channel invite table, or
  changing existing public route paths and operation ids.
- New public error codes or special private-channel error responses beyond
  `404 NOT_FOUND`.
- Channel avatars, ownership transfer, subscriber pagination, notifications, or
  channel-specific mute/unread behavior.
- Changes to group visibility semantics, group invite behavior, direct chats,
  secret chats, media forwarding mechanics, or message editing/deletion.
- Changes to `.env.example`, new environment variables, or unrelated lint fixes.

## 5. Architecture overview

```text
PATCH /api/chats/:chatId/visibility
  -> GroupController (request scope, Zod, ApiResponse)
     -> GroupService.setVisibility
        -> MessagingPolicy.requireManagedOwner
        -> ChatRepository.setVisibility
        -> ChatService.view

GET|POST|DELETE /api/chats/:chatId/invite
POST /api/chats/invite/:token/join
  -> ChatInviteController (request scope, Zod, ApiResponse)
     -> ChatInviteService.get / issue / revoke / redeem
        -> ChatInviteRepository (existing group_invites table)
        -> ChatInviteTokenFactory (existing hash-only token logic)
        -> MessagingPolicy.requireManagedOwner / assertPairUnblocked
        -> ChatMemberRepository.addInvitee (role + optional cap)
        -> ChatRepository.findById
        -> ChatService.view
        -> AppConfig.appOrigin and AppConfig.groups.maxMembers

POST /api/chats/:chatId/subscribe
  -> ChannelController
     -> ChannelService.subscribe
        -> MessagingPolicy.requireChannel / assertChannelJoinable /
           assertChannelUnblocked
        -> ChatMemberRepository.addOrReactivateSubscriber

POST /api/chats/:chatId/messages/:messageId/forward
  -> MessageController
     -> MessageService.forward
        -> MessagingPolicy.requireMember / assertChatUnblocked
        -> ChatPermissionService.assertCanPost(target)
        -> ChatRepository.findById(source)
        -> MessageRepository.create(with forwardedFromTitle)
        -> MessagePresenter (forwardedFromTitle in JSON)
```

`MessagingPolicy`, `ChatService`, and all services/controllers remain bound in
the messages child container. Controllers are request-scoped and resolved from
`req.container`; `MessagesRouter` stays singleton-safe. Literal `/invite/...`
routes remain registered before `/:chatId/...` routes.

## 6. Data model

### 6.1 `chats.visibility`

No column or constraint change. The existing `chats_visibility_check` already
allows `private` and `public`. Update the schema comment and repository/port
comments to describe the managed-chat use: metadata for groups, subscription
policy for channels.

`ChatRecord`, `ChatView`, and `ChatViewPresenter` already carry and emit
`visibility` for groups and channels; no presenter change is required.

### 6.2 `group_invites`

No schema change. The table already has one row per chat, a unique token hash,
a four-character hint, creator/timestamps, and cascade deletion. Update the
Drizzle comment to say one active invite per group or channel. Rename only
TypeScript symbols if needed for clarity; the physical table, index, and
constraint names stay unchanged.

### 6.3 `messages.forwarded_from_title`

Add a nullable `text` column after `forwarded_from_message_id` with explicit
checks:

- `messages_forwarded_title_check`: value is `null` or 1–128 characters;
- `messages_forwarded_title_source_check`: value is `null` or
  `forwarded_from_chat_id` is not null.

PostgreSQL propagates added columns and checks to every `messages` partition.
No index is added: attribution is read with the message row and has no query
predicate. Add the field to `messageSelection`, `MessageMapper`, `MessageRecord`,
`CreateMessageInput`, `PostgresMessageRepository.create`, `MessagePresenter`,
and the `Message` OpenAPI schema as `forwardedFromTitle: string | null`.

### 6.4 `chat_members`

No schema change. The `subscriber` role and soft-leave fields already exist.
Invite redemption uses the same row lock and reactivation path as group invites,
with the target role chosen by the service.

## 7. Components and ports

### 7.1 Visibility policy

- Widen `GroupService.setVisibility` to call `requireManagedOwner` instead of
  `requireGroupOwner`; the method name stays `setVisibility`, and the router keeps
  the same handler and operation id.
- Keep `requireChannel`, `requireGroup`, `requireManagedChat`,
  `requireGroupOwner`, `requireChannelOwner`, `requireManagedOwner`,
  `assertPairUnblocked`, `assertChannelUnblocked`, and `assertChatUnblocked`.
- Add `assertChannelJoinable(chat: ChatRecord, userId: string)`. It returns
  immediately for `public`. For `private`, it looks up the caller's membership;
  an active row passes, while a missing or soft-left row throws
  `NotFoundException('Channel not found')` to avoid disclosing the channel.

### 7.2 `ChannelService.subscribe`

Order of checks:

1. `requireChannel(chatId)`;
2. `assertChannelJoinable(chat, userId)`;
3. `assertChannelUnblocked(chat, userId)`;
4. `members.addOrReactivateSubscriber(chatId, userId.toLowerCase())`.

The return value remains `{ view, created }`. A private-channel non-member is
rejected before the block check so no channel-specific information leak occurs;
active members still receive the existing block behavior.

### 7.3 Invite components

- Rename the TypeScript invite entities/ports/services to `ChatInviteRecord`,
  `ChatInviteTokenFactory`, `ChatInviteRepository`,
  `PostgresChatInviteRepository`, `ChatInviteMapper`, and `ChatInviteService`.
  Update `MESSAGES_TYPES`, container bindings, imports, and tests in the same
  change. Keep existing public error codes and route operation ids.
- `ChatInviteTokenFactory.generate()` and `.hash(token)` keep their current
  implementation.
- `ChatInviteRepository` keeps `findByChatId`, `findByTokenHash`, `upsert`, and
  `delete`.
- `ChatInviteService.get`, `issue`, and `revoke` require a managed-chat owner via
  `MessagingPolicy.requireManagedOwner`; `issue` keeps the existing
  `{ invite, token, url, rotated }` result.
- `ChatInviteService.redeem(userId, token)` hashes the token, resolves the
  invite, requires the referenced chat to be `group` or `channel`, checks the
  owner block pair, treats active membership as a no-op, and calls
  `ChatMemberRepository.addInvitee` with the role and cap described below.
- `ChatInviteController` owns the four invite handlers. `GroupController` drops
  its invite handlers but keeps group creation, members, roles, visibility,
  leave, and delete. Router operation ids and paths do not change.

### 7.4 `ChatMemberRepository.addInvitee`

Generalize the signature to:

```ts
addInvitee(
  chatId: string,
  userIds: readonly string[],
  role: 'member' | 'subscriber',
  maxMembers: number | null,
): Promise<{ added: ChatMemberRecord[]; full: boolean }>;
```

The existing row lock and capacity check remain. `maxMembers: null` means no
capacity check. Group callers pass `AppConfig.groups.maxMembers` and `'member'`;
channel invite redemption passes `null` and `'subscriber'`. Reactivation forces
the requested role and preserves read/mute/timer fields.

### 7.5 `MessageService.forward`

After the existing secret, membership, target posting, and block checks, load
the source chat with the injected `ChatRepository`. Set:

```ts
forwardedFromTitle: sourceChat?.type === 'channel' ? sourceChat.title : null
```

The source chat should exist because membership is FK-backed; a defensive null
still produces `null`. Keep `forwardedFromChatId` and
`forwardedFromMessageId` unchanged. The snapshot is taken at forward time, so a
later channel rename or deletion does not alter the forwarded copy.

## 8. Behavior

### 8.1 Visibility and subscription

`POST /api/chats/channel` still creates a `public` channel.
`PATCH /api/chats/:chatId/visibility` accepts only `private` or `public`, is
owner-only for groups and channels, and returns the refreshed `ChatView`.

For a public channel, `POST /:chatId/subscribe` behaves exactly as Phase 3.4.
For a private channel, active members keep the 200 no-op; the owner is always
active and cannot leave. A non-member or soft-left user receives
`404 NOT_FOUND` without a channel-specific error code. Switching back to
`public` restores open subscription immediately.

### 8.2 Invites

A channel invite follows the group lifecycle: `POST` returns the raw token and
URL once, `GET` returns only hint/timestamps, `DELETE` is idempotent, and
rotation/revocation invalidates earlier copies. Redemption of a valid channel
token produces an active `subscriber` row. Redemption of a valid group token
continues to produce `member`. The owner redeeming either link is a no-op.

### 8.3 Forward attribution

Forwarding a channel text or media message into a group, direct chat, or another
channel keeps the existing copy semantics and adds
`forwardedFromTitle: <source channel title>` to the response and stored row.
Forwarding from a group or direct chat leaves the field `null`. The title is a
snapshot: it is not a live join to the source chat and remains after source
renames or deletion. Explicit forwarding is the content-sharing decision, so
private channel titles are included when a subscriber forwards their content.

## 9. Errors

| Situation                                              | Status / code                  |
| ------------------------------------------------------ | ------------------------------ |
| Non-member subscribes to a private channel             | `404 NOT_FOUND`                |
| Non-owner manages visibility or an invite              | `403 FORBIDDEN`                |
| Owner reads an invite when none is active              | `404 GROUP_INVITE_NOT_FOUND`   |
| Unknown, revoked, or rotated invite token              | `404 GROUP_INVITE_INVALID`     |
| Invite redeemer blocked by the owner                   | `403 USER_BLOCKED`             |
| Group is at `GROUP_MAX_MEMBERS`                        | `409 GROUP_FULL`               |
| Subscriber forwards into a channel with no parent      | `403 CHANNEL_ADMIN_REQUIRED`   |
| Missing chat                                           | `404 NOT_FOUND`                |
| Target membership or channel posting check fails       | `403 NOT_CHAT_MEMBER` / `403 CHANNEL_ADMIN_REQUIRED` |
| Invalid visibility body or chat id                     | `400 VALIDATION_ERROR`         |

No status code is chosen outside `ErrorMapper`. No new public code is added.
The shared OpenAPI error enum continues to derive from `ErrorCode`.

## 10. HTTP contracts

All routes already exist and keep their operation ids:

| Method   | Path                                            | Operation id           |
| -------- | ----------------------------------------------- | ---------------------- |
| `PATCH`  | `/api/chats/:chatId/visibility`                 | `chats.setVisibility`  |
| `GET`    | `/api/chats/:chatId/invite`                     | `chats.getInvite`      |
| `POST`   | `/api/chats/:chatId/invite`                     | `chats.issueInvite`    |
| `DELETE` | `/api/chats/:chatId/invite`                     | `chats.revokeInvite`   |
| `POST`   | `/api/chats/invite/:token/join`                 | `chats.joinByInvite`   |
| `POST`   | `/api/chats/:chatId/subscribe`                  | `chats.subscribe`      |
| `POST`   | `/api/chats/:chatId/messages/:messageId/forward` | `chats.forwardMessage` |

Update route descriptions to say “group or channel” where appropriate, keep
`GroupInvite`/`GroupInviteIssue` schema ids for compatibility, and add
`forwardedFromTitle` to `messageSchema`. Write routes continue to use the shared
`rl:messages:` limiter, and every response uses `ApiResponse` envelopes.

## 11. Testing

- Unit: `MessagingPolicy.assertChannelJoinable`; `ChannelService.subscribe` for
  public, private, active-member, soft-left, and blocked cases;
  `ChatInviteService` issue/rotate/revoke/get/redeem for groups and channels,
  invalid token, block, capacity, active no-op, and reactivation;
  `ChatMemberRepository.addInvitee` role/cap behavior via repository tests;
  `MessageService.forward` attribution for channel and non-channel sources while
  preserving source-vs-target permission calls; `MessagePresenter` output.
- Repository/integration: review generated migration SQL; verify the column,
  checks, selection, and mapper; public open subscribe; private non-member
  `404`; existing subscriber retention; toggle back to public; channel invite
  lifecycle (issue → get → redeem → rotate → old invalid → revoke → new invalid);
  non-owner `403`; blocked redeemer `403`; group invite and
  `GROUP_MAX_MEMBERS` unchanged; forward to a group/direct chat includes
  `forwardedFromChatId`, `forwardedFromMessageId`, and `forwardedFromTitle`;
  ordinary forwards have `null` title; target-side
  `CHANNEL_ADMIN_REQUIRED`; secret behavior unchanged; OpenAPI operation ids
  and new field present.
- Verification: `npm run typecheck`, `npm run lint`, `npm run build`,
  `npm run db:check`, and full Vitest. Live HTTP smoke covers health, OpenAPI,
  unauthenticated `401`, one success path, and one error path; remove temporary
  users and stop any API process or started services afterward.

## 12. Documentation and operations

- README: update the channel section and messaging route table for private
  channels, channel invites, and `forwardedFromTitle`; note that existing
  `GROUP_INVITE_*` codes cover both group and channel invites.
- No `.env.example` change; no new configuration.
- `npm run db:generate` creates the next migration, which is reviewed as SQL
  before `npm run db:migrate`; `npm run db:check` confirms no drift.
- `plan.md` stays untracked/gitignored and receives the final handoff with
  commit ids, verification evidence, and any remaining risks.
