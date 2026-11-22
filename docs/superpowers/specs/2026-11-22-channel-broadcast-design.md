# Design — broadcast channels (Phase 3.4)

Status: design approved in conversation on 2026-11-22; this document is the
implementation authority pending the user's written-spec review.

## 1. Context and intent

Phases 3.1–3.3 delivered group CRUD, fixed admin roles, and group privacy with
invite links. The next roadmap item in `plan.md` is Phase 3.4: “Channels:
broadcast channels, subscribers, admin-only posting, comments/threads”. Channel
privacy, invite links, and forwarding are explicitly reserved for Phase 3.5.

The `chats` table already allows `type='channel'`, `chat_members` already carries
roles and soft-leave state, and `messages.reply_to_message_id` already supports
threaded replies. No channel-specific code exists yet.

Success means:

- a verified user can create a public channel and subscribe or unsubscribe by
  chat id without owner approval;
- only subscribers can read history or write; non-subscribers receive the
  existing `403 NOT_CHAT_MEMBER`;
- channel owners can appoint admins through the existing role routes; owner and
  admins publish top-level posts, while subscribers write threaded comments;
- comments may reply to other comments to any depth;
- channel posts and comments use the existing message, media, pin, mention,
  read-receipt, and search infrastructure without a parallel subsystem;
- groups, direct chats, secret chats, and all prior auth/error contracts are
  unchanged.

## 2. Goals

- Add one migration for the `subscriber` membership role and a nullable,
  channel-only `chats.description` column.
- Add a `ChannelService` for channel creation and open subscription.
- Generalize the managed-chat member, role, leave, and delete paths so they work
  for groups and channels without duplicated logic.
- Extend message permissions so channel posting is owner/admin-only while
  threaded comments are open to subscribers.
- Add documented routes and Zod contracts under the existing `/api/chats`
  router, one new public error code, and the corresponding `ErrorMapper` entry.
- Cover the lifecycle with unit and integration tests, update the README, and
  run the full verification suite plus a live HTTP smoke.

## 3. Confirmed decisions

1. **Architecture:** extend the messages module, `chats`, `chat_members`, and
   `messages`. No new module, namespace, post table, subscriber table, or thread
   table.
2. **Scope:** Phase 3.4 only. Channel privacy, channel invite links, forwarding
   to chats/groups, channel discovery/search, and channel-specific mute/unread
   settings are out of scope.
3. **Creation and privacy:** any verified user creates a channel; new channels
   are `visibility='public'`. The flag is stored and exposed in `ChatView`, but
   `setVisibility` and group invite routes remain group-only in this phase.
4. **Join policy:** open self-join by chat id. `subscribe` is idempotent: 201 on
   first subscription, 200 for an active subscriber or a soft-left member being
   reactivated. Reactivation preserves read/mute/self-destruct fields. No
   approval queue or invite requirement.
5. **Membership:** `chat_members.role` gains `subscriber`; the check constraint
   becomes `member | admin | owner | subscriber`. Subscribers use the same
   soft-leave row, role routes, unread watermark, and mute fields as members.
6. **Read access:** an active subscription is required for history, message
   reads, and writes. Non-subscribers get the existing `403 NOT_CHAT_MEMBER`.
7. **Admin appointment:** the channel owner promotes or demotes admins through
   the existing `POST|DELETE /api/chats/:chatId/members/:userId/admin` routes.
   Owner-only invariants remain unchanged: the owner cannot leave or be removed.
8. **Threads:** a channel message with `reply_to_message_id = null` is a
   top-level post and requires `owner` or `admin`. Any message with a parent is a
   comment; any active subscriber may reply to a post or to another comment, so
   nesting is unbounded. The parent must exist in the same chat.
9. **Moderation:** authors may edit/delete their own messages. The owner may
   modify any message. Admins may modify comments but not top-level posts.
   Existing deletion side effects (mentions, pins, media release) apply.
10. **Blocking:** channel reads and writes check only the block relationship
    between the caller and the channel owner. The existing pairwise fan-out over
    every member is O(subscribers) and must not run for channels; blocking of
    channel content by a subscriber is a later-phase concern.
11. **Forwarding:** forwarding out of a channel requires an active subscription.
    Forwarding into a channel creates a top-level message and therefore requires
    `owner`/`admin`, the same as any other post. Phase 3.5 adds dedicated channel
    forwarding behavior.
12. **Errors:** one new public code, `CHANNEL_ADMIN_REQUIRED` → 403, for a
    non-admin top-level post. Existing `NOT_CHAT_MEMBER`, `FORBIDDEN`,
    `USER_BLOCKED`, and validation errors are reused. Idempotent subscription
    needs no new conflict code.
13. **Migration:** generated after `0025`, reviewed as SQL, and applied with
    `npm run db:migrate`. No applied migration is edited.
14. **Verification:** type check, lint, build, Drizzle drift check, full Vitest
    suite, and a live smoke with cleanup. The known pre-existing
    `is-prime.test.ts` lint errors and `self-destruct-timer.ts` warning may
    remain and must be reported, not silently fixed.

## 4. Non-goals

- Channel privacy toggles, channel invite links, or channel join requests.
- Forwarding channel posts into chats/groups with channel attribution.
- Public channel discovery, directory listing, previews, or search.
- Channel avatars, ownership transfer, subscriber pagination, or notifications.
- New configuration or `.env.example` changes.
- Changes to group, direct, or secret chat semantics, including group invite
  links and group visibility.
- A separate thread entity, comment endpoint, or comment-specific id.

## 5. Architecture overview

```text
POST /api/chats/channel
POST /api/chats/:chatId/subscribe
GET|POST|DELETE /api/chats/:chatId/members[..]
POST|DELETE /api/chats/:chatId/members/:userId/admin
POST /api/chats/:chatId/leave
DELETE /api/chats/:chatId
POST /api/chats/:chatId/messages[ + media variants]
  -> MessagesRouter (request scope, bearer auth, verified email, write rate limit)
  -> ChannelController / GroupController / MessageController (Zod, req.user, ApiResponse)
       -> ChannelService.createChannel / subscribe
       -> GroupService (managed-chat member, role, leave, delete operations)
       -> ChatPermissionService.assertCanPost / assertCanModifyMessage / assertCanDownload
            -> MessagingPolicy.requireChannel / requireChannelOwner / requireMember
            -> ChatMemberRepository.find / addOrReactivate / setRole
            -> ChatRepository.findById / createChannel
       -> MessageService.send / sendMedia / sendMediaFromUpload / forward / list / edit / remove
            -> MessageRepository (existing partitioned messages table)
       -> ChatService.view (ChatView with description and visibility)
```

`ChannelController`, `ChannelService`, and `ChatPermissionService` are bound in
the messages child container. Controllers are request-scoped and resolved from
`req.container`. Literal `/channel` is registered before `/:chatId/...` routes.

`GroupService` and `GroupController` keep their group-create, visibility, and
invite methods. Their member-management methods accept `group` or `channel` via
a shared guard; group-only rules remain enforced in the group-only methods.

## 6. Data model

### 6.1 `chat_members.role`

Extend `chat_members_role_check` to `('member', 'admin', 'owner', 'subscriber')`
and add `subscriber` to the `ChatMemberRole` union. No other column changes;
`joined_at`, `left_at`, `last_read_message_id`, mute, and self-destruct fields
keep their current meaning.

### 6.2 `chats.description`

Add nullable `description: text('description')` with an explicit
`chats_description_check` limiting it to 0–280 characters when present and an
explicit `chats_channel_description_check` requiring it to be null unless
`type='channel'`. `ChatRecord` and `ChatView` carry the nullable value; response
presenters emit it as `description: null` for other chat types so existing
clients see a stable shape.

### 6.3 Messages and threads

No schema change. `messages.reply_to_message_id` is the thread edge. Because
message ids are primary-keyed by `(chat_id, id)`, parent lookups always filter
by chat id and cannot cross chats. Existing indexes serve channel history reads
and partition pruning. No new index is added without a measured predicate.

## 7. Components and ports

### 7.1 `ChannelService`

```ts
createChannel(userId: string, title: string, description: string | null): Promise<ChatView>;
subscribe(userId: string, chatId: string): Promise<{ view: ChatView; created: boolean }>;
```

`createChannel` inserts the chat with `type='channel'`, `visibility='public'`,
`description`, and `created_by=userId`, plus the creator's active `owner` row in
one transaction. `subscribe` requires the chat to be a channel, applies the
existing owner block check, then inserts or reactivates a `subscriber` row. A
reactivated row keeps `role='subscriber'` and all read/mute/timer fields; a
currently active row is a no-op.

### 7.2 Managed-chat generalization

- `GroupService.listMembers`, `promoteAdmin`, `demoteAdmin`, `removeMember`,
  `leave`, and `deleteGroup` call a shared `requireManagedChat(chatId)` guard and
  then the existing active-membership/owner checks. Their method names stay the
  same to limit churn; only the accepted chat types widen.
- `MessagingPolicy` gains `requireChannel(chatId)`, `requireChannelOwner(chatId,
  userId)`, and `assertChannelUnblocked(chatId, userId)`. `assertChatUnblocked`
  delegates to the channel variant for `type='channel'` and keeps the pairwise
  loop for other types. The channel variant resolves the active owner row and
  checks only that pair; if no active owner exists, the check is a no-op.
- `ChatMemberRepository` gains `addOrReactivateSubscriber(chatId, userId)` and
  reuses the existing `setRole` for promotion/demotion. Channel capacity is not
  capped in Phase 3.4.

### 7.3 `ChatPermissionService`

Renames and extends the existing `GroupPermissionService`; the DI binding and
all imports are updated in one change.

- `assertCanPost(chatId, userId, replyToMessageId: string | null)`: no-op
  outside channels; in channels, a null parent requires `owner`/`admin`, while a
  non-null parent requires any active membership. The parent's existence is
  already validated by `MessageService`.
- `assertCanModifyMessage(chatId, userId, senderId, isComment)`: no-op outside
  channels; in channels, author and owner pass, admins pass only for comments,
  and everyone else receives `403 FORBIDDEN`.
- `assertCanDownload(chatId, userId)`: no-op outside channels; in channels it
  requires an active membership.

`MessageService` and `ChatPermissionService` are the only places channel post
rules are enforced; controllers never inspect roles directly.

### 7.4 `MessageService` call sites

All text, media, upload, and forward writes pass the resolved parent id (or
`null`) to `assertCanPost`. Reads, writes, and forwards call
`assertChatUnblocked`, which is channel-aware. `edit` and `remove` pass whether
the target message has a parent to `assertCanModifyMessage`. Secret-chat and
direct-chat behavior is untouched.

## 8. Behavior

### 8.1 Create and subscribe

`POST /api/chats/channel` validates a 1–128 character title and optional 0–280
character description, then returns the creator's `ChatView` with 201.
`POST /api/chats/:chatId/subscribe` returns 201 with `created: true` on first
subscription and 200 with `created: false` for an active or reactivated row.
The owner subscribing to their own channel is an idempotent no-op.

### 8.2 Members and roles

Member listing returns active subscribers with their role. The owner may
promote a subscriber to `admin` and demote an admin back to `subscriber`; the
owner row is immutable. Removing a member and leaving set `left_at` and hide the
row from all membership reads. Only the owner may delete a channel; cascade
removes members and messages.

### 8.3 Posting and commenting

Owner/admin writes with no `replyToMessageId` create posts. Any active
subscriber may send a message with a `replyToMessageId` pointing at a message in
the same channel, including another comment. A missing parent remains the
existing `400 BAD_REQUEST`. A subscriber attempting a parentless post receives
`403 CHANNEL_ADMIN_REQUIRED`. Media and forwarded messages follow the same
rule.

### 8.4 Reading and moderation

History reads require an active subscription and use the existing keyset
pagination; comments appear inline with their `replyToMessageId`, and clients
render the thread. Edit/delete follows the role rules in decision 9. Soft-left
subscribers cannot read or write until they resubscribe.

## 9. Errors

| Situation                                               | Status / code               |
| ------------------------------------------------------- | --------------------------- |
| Non-admin top-level channel post, media post, or forward | `403 CHANNEL_ADMIN_REQUIRED` |
| Non-subscriber reads or writes a channel                | `403 NOT_CHAT_MEMBER`       |
| Non-owner manages members, roles, or deletes channel    | `403 FORBIDDEN`             |
| Caller blocked by the channel owner                     | `403 USER_BLOCKED`          |
| Reply target is absent or from another chat             | `400 BAD_REQUEST`           |
| Target chat is not a channel for channel-only routes    | `404 NOT_FOUND`             |
| Invalid title, description, or chat id                  | `400 VALIDATION_ERROR`      |

`CHANNEL_ADMIN_REQUIRED` is added to `ErrorCode`, implemented in the domain
error layer, mapped to 403 by `ErrorMapper`, and reflected in the shared OpenAPI
error enum derived from `ErrorCode`. No HTTP status is chosen outside
`ErrorMapper`.

## 10. HTTP contracts

All routes are registered through `DocumentedRouter` with `operationId`s:

| Method   | Path                                            | Operation id        |
| -------- | ----------------------------------------------- | ------------------- |
| `POST`   | `/api/chats/channel`                            | `chats.createChannel` |
| `POST`   | `/api/chats/:chatId/subscribe`                  | `chats.subscribe`   |
| `GET`    | `/api/chats/:chatId/members`                    | existing `chats.listGroupMembers` (unchanged) |
| `POST`   | `/api/chats/:chatId/members`                    | existing `chats.addGroupMembers` (unchanged) |
| `DELETE` | `/api/chats/:chatId/members/:userId`            | existing `chats.removeGroupMember` (unchanged) |
| `POST`   | `/api/chats/:chatId/members/:userId/admin`      | existing `chats.promoteAdmin` (unchanged) |
| `DELETE` | `/api/chats/:chatId/members/:userId/admin`      | existing `chats.demoteAdmin` (unchanged) |
| `POST`   | `/api/chats/:chatId/leave`                      | existing `chats.leaveGroup` (unchanged) |
| `DELETE` | `/api/chats/:chatId`                            | existing `chats.deleteGroup` (unchanged) |

Generalized routes keep their existing operation ids and request schemas so no
client contract breaks; their documented descriptions are updated to say
“group or channel”. Write routes use the shared `rl:messages:` limiter. Every
response uses the injected `ApiResponse` service and the documented envelopes.

## 11. Testing

- Unit: `ChannelService` create/subscribe/reactivate/block/no-op;
  `ChatPermissionService` post/comment/download/moderation rules for channels,
  groups, and direct chats; `MessagingPolicy` channel owner and block checks;
  `ChatService.view` description mapping; the new error mapping.
- Repository/integration: generated migration SQL reviewed; role check accepts
  `subscriber` and rejects unknown roles; description constraints; channel
  creation and subscription; open self-join and leave/rejoin state preservation;
  admin promotion/demotion and owner immutability; owner post succeeds while
  subscriber parentless post returns `403 CHANNEL_ADMIN_REQUIRED`; subscriber
  comment and nested reply succeed; non-subscriber read returns
  `403 NOT_CHAT_MEMBER`; media and forwarded posts follow the same rule;
  edit/delete moderation; non-owner management `403`; owner delete cascades;
  group/direct/secret behavior unchanged; all OpenAPI operation IDs present.
- Verification: `npm run typecheck`, `npm run lint`, `npm run build`,
  `npm run db:check`, full Vitest, and a live HTTP smoke covering health,
  OpenAPI routes, unauthenticated `401`, one success path, and the
  `CHANNEL_ADMIN_REQUIRED` error path. Any temporary users are removed and the
  API process is stopped afterward.

## 12. Documentation and operations

- README: document channel creation, open subscription, subscriber-only reads,
  owner/admin posts, threaded comments, nested replies, admin promotion, and the
  Phase 3.5 boundary. Add the two new route rows and the new error code.
- No `.env.example` change; no new config values.
- `npm run db:generate` creates the next migration; it is reviewed as SQL before
  `npm run db:migrate`, and `npm run db:check` confirms no drift.
- `plan.md` stays untracked/gitignored and is updated with the handoff after
  implementation, including commit ids, verification evidence, and any
  remaining minor follow-ups.
