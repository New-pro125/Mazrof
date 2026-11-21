# Design — group admin roles and fixed permissions (Phase 3.2)

Status: design approved in chat on 2026-11-21; implementation plan pending written-spec review.

## 1. Context and intent

Phase 3.1 delivered group CRUD on `/api/chats`: owner-only membership writes, soft leave,
reactivation, block checks, and the `GROUP_MAX_MEMBERS` cap. The database check constraint,
`ChatMemberRole`, and the OpenAPI member schema already reserve `admin`, but no code path can
assign it and all active group members currently have identical messaging rights.

Phase 3.2 makes `admin` assignable and enforces a fixed owner/admin/member permission matrix for
group posting, message moderation, and media download URL issuance. It extends `/api/chats`; it
does not add a new module or `/api/groups`.

## 2. Goals

1. Let the group owner promote an active member to admin and demote an admin back to member.
2. Enforce the fixed role matrix for group message sends, edits, deletes, and read-driven media
   download URL issuance.
3. Preserve direct and secret chat behavior exactly, including sender-only edit/delete.
4. Keep the response envelope, documented-route registry, error layering, and dependency-injection
   conventions already used by the messages module.

## 3. Non-goals

- No per-group permission toggles or configuration.
- No admin role above admin, no multiple owners, and no ownership transfer.
- No changes to direct or secret chats.
- No notification, audit log, or permission-change history.
- No new database table, column, index, or migration.
- No change to chat-list ordering or unread semantics when roles change.
- No revocation of already-issued signed media URLs; their existing TTL remains authoritative.

## 4. Decisions

### 4.1 Fixed role matrix

| Action | Member | Admin | Owner |
| --- | --- | --- | --- |
| Post text, reply, and media | Yes | Yes | Yes |
| Edit/delete own message | Yes | Yes | Yes |
| Edit/delete another member’s message | No | Yes | Yes |
| Edit/delete the owner’s message | No | No | Yes |
| Receive signed URLs for group media | Yes | Yes | Yes |
| Promote/demote admins | No | No | Yes |
| Delete the group | No | No | Yes |
| Add/remove members | No | No | Yes |

Admins may delete any non-owner message, including media messages and messages sent by other
admins. Editing remains text-only as it is today, so an admin cannot edit another user’s media
message; deletion is the moderation action for media. Direct and secret chats keep the sender-only
edit/delete rule regardless of group role.

### 4.2 Scope

All new checks apply only when `chats.type = 'group'`. For other chat types, every new permission
method is a no-op and existing behavior is unchanged. A non-active group member (`left_at IS NOT
NULL`) fails every group check.

### 4.3 Owner immutability

The owner row is unique and immutable with respect to role. Only one owner exists. Attempts to
promote or demote the owner return `409 OWNER_ROLE_IMMUTABLE`. The owner cannot leave or be removed
under the Phase 3.1 rules.

### 4.4 Role assignment API

Only the owner may change roles. Two dedicated, documented routes are added:

- `POST /api/chats/:chatId/members/:userId/admin` — promote an active member to admin.
- `DELETE /api/chats/:chatId/members/:userId/admin` — demote an active admin to member.

Both return `200` with the updated `GroupMemberView` envelope so clients can refresh the role
immediately. Repeated promote/demote is idempotent: an already-admin promotion or already-member
demotion returns `200` without a write. A missing or soft-left target returns `404`. A non-owner
caller returns `403`. The existing `memberParamsSchema` supplies canonical UUID route parameters.

Operation IDs are `chats.promoteAdmin` and `chats.demoteAdmin`; request and response schemas are
registered through `DocumentedRouter` and reuse the existing group-member OpenAPI schema.

### 4.5 Persistence

`ChatMemberRepository` gains `setRole(chatId, userId, role): Promise<ChatMemberRecord | null>`.
The PostgreSQL implementation updates only an active membership row (`left_at IS NULL`) and sets
only the `role` column. It returns `null` when no active row exists. No `joinedAt`, `leftAt`,
read watermark, mute, or self-destruct preference is changed. `GroupService` translates `null` to
`NotFoundException`.

Promoting or demoting a soft-left member is not supported; the owner must re-add the member first.
Because Phase 3.1 reactivation preserves role, a removed admin regains admin on re-add unless the
owner explicitly demotes before removal.

### 4.6 Permission service

A dedicated `GroupPermissionService` is added to `src/modules/messages/logic`. It depends on
`ChatRepository` and `ChatMemberRepository` through their ports and exposes:

- `assertCanPost(chatId, userId): Promise<void>` — no-op outside groups; requires an active group
  membership. All active group roles may post, so this centralizes the rule for future changes.
- `assertCanModifyMessage(chatId, userId, senderId): Promise<void>` — no-op outside groups. In a
  group, the sender may always modify; an admin may modify any non-owner message, including another
  admin’s; the owner may modify any message; an admin may not modify the owner’s message.
- `assertCanDownload(chatId, userId): Promise<void>` — no-op outside groups; requires an active
  group membership. This makes the “active members only” download rule explicit on read paths.

`MessageService` calls `assertCanPost` in text, media, upload-media, and forward sends;
`assertCanModifyMessage` in edit/remove in place of the current blanket sender check for groups;
and `assertCanDownload` in list/search before records are presented. Forwarding to a group requires
active membership in the target group. Existing block checks remain in `MessagingPolicy`.

`MessagePresenter` is unchanged. Every path that builds a message view already passes through a
service read that checks membership and block state, so presentation does not need another role
dependency.

### 4.7 Errors

| Condition | Error | Status |
| --- | --- | --- |
| Non-owner attempts a role change | `ForbiddenException` | 403 |
| Target membership missing or soft-left | `NotFoundException` | 404 |
| Owner role change attempted | `OwnerRoleImmutableException` | 409 |
| Member edits/deletes another member’s message | `ForbiddenException` | 403 |
| Admin edits/deletes the owner’s message | `ForbiddenException` | 403 |

Add `OWNER_ROLE_IMMUTABLE` to `ErrorCode`, add `OwnerRoleImmutableException` to the domain error
layer, map it to 409 in `ErrorMapper`, and document it in the shared OpenAPI error components.
Domain errors carry no HTTP status. No other new public error code is introduced.

### 4.8 Media semantics

Active group members may receive signed download URLs for all group media. A member who leaves, or
an outsider, cannot call message read paths and therefore cannot obtain a new URL. Signed URLs are
bearer credentials until their existing TTL expires; this phase does not add per-object ACLs or
revoke leaked URLs. Deleting a media message continues to release the underlying object when no
other message references it.

## 5. Component and data flow

1. `GroupController.promote/demote` parses `memberParamsSchema`, resolves the authenticated user
   from `req.container`, and calls `GroupService`.
2. `GroupService` loads the group, requires the caller’s active owner membership, finds the target
   active membership, rejects owner targets, calls `setRole`, and returns the refreshed member view.
3. `GroupPermissionService` is injected into `MessageService`. Group checks consult chat type and
   active membership; non-group checks return immediately.
4. `DocumentedRouter` registers the two routes with contracts; duplicate operation IDs or paths
   fail at boot as usual.
5. No module depends on another feature module; all new shared behavior stays inside `messages`
   and uses `core` ports.

## 6. Testing

- Unit: `GroupPermissionService` for the complete matrix, non-group no-ops, left-member rejection,
  admin-versus-owner moderation, and forward-target checks.
- Unit: `GroupService` for owner-only promote/demote, owner immutability, idempotence, missing
  target mapping, and no duplicate role writes.
- Repository integration: `setRole` updates only an active row and preserves all other fields;
  soft-left target returns `null`.
- End-to-end: promote/demote success, `403` for non-owner, `404` for missing/left target, `409`
  for owner target, idempotent repeats, admin edit/delete of member messages, admin rejection on
  owner messages, member rejection on others’ messages, owner moderation, direct-chat sender-only
  behavior unchanged, and media URL issuance for active members.
- Verification: `npm run verify`, `npx vitest run`, `npm run build`, `npm run db:check`, plus a live
  HTTP smoke of the success and error paths. The known pre-existing `tests/unit/is-prime.test.ts`
  lint failures and `self-destruct-timer.ts` warning are reported, not silently fixed.

## 7. Documentation

Update the README group section with the role matrix, the two routes, and the idempotence/owner
rules. Add `OWNER_ROLE_IMMUTABLE` to error documentation. No configuration or `.env.example`
change is needed. The spec is committed with `git add -f` because Markdown files other than
`README.md` and `AGENTS.md` are gitignored.

## 8. Definition of done

All six testing categories pass, live smoke verifies at least one success and one error path per new
route and permission rule, documentation is updated, temporary users are removed, API processes are
stopped, and the tracked tree is clean on local `main` with nothing pushed.
