# Managed chats (groups & channels) frontend integration — design

## 1. Purpose

Replace the placeholder group/channel screens and legacy `/api/v1` group/channel services with a real
frontend integration backed by the existing backend chat API. This is the first managed-chat slice: it
covers messaging views plus full lifecycle management (create, membership, roles, visibility, invites,
mute, leave, delete) for groups and channels.

This spec extends `2026-11-28-backend-chat-design.md` and `2026-11-28-media-messaging-integration-design.md`.
Where those specs defer groups/channels, this slice defines the frontend integration only.

## 2. Goals

1. Selecting a group or channel renders real chat history, message presenters, and working text/media compose.
2. Users can create groups/channels, subscribe to channels, and manage members, roles, visibility, invites, mute, leave, and delete through real backend actions.
3. Invite links issued by the backend (`/invite/{token}`) work end to end, including login for signed-out users.
4. Legacy group/channel services and member hooks are removed; their consumers use `features/chat`.
5. Existing component markup, data-test selectors, and established test patterns are preserved wherever a real flow replaces a placeholder.

## 3. Non-goals

- Backend changes, migrations, new dependencies, or new top-level folders.
- Secret/E2EE chats and their crypto flows.
- Group/channel title or description editing: the backend exposes no such endpoint.
- Global user discovery: the backend has no global user-search endpoint; member refs are UUID or `@username`.
- Pins, mentions, drafts, message search, notifications/Web Push, stories, calls, and the unrelated Settings/User/Admin legacy services.
- Redesign of visual style, Tailwind tokens, or unrelated test selectors.

## 4. Context and constraints

### 4.1 Backend surface consumed (read-only)

All routes are under `/api/chats`, require bearer auth and verified email, and return the standard envelope.
Every frontend call must use `backendFetch` with explicit `cache: "no-store"`.

| Capability     | Endpoint                                                                         | Notes                                          |
| -------------- | -------------------------------------------------------------------------------- | ---------------------------------------------- |
| Create group   | `POST /group`                                                                    | `{ title, members: ref[] }`, max 256 refs      |
| Create channel | `POST /channel`                                                                  | `{ title, description? }`                      |
| Subscribe      | `POST /:chatId/subscribe`                                                        | Channel only                                   |
| Visibility     | `PATCH /:chatId/visibility`                                                      | `{ visibility: "private" \| "public" }`, owner |
| Invite         | `GET\|POST\|DELETE /:chatId/invite`                                              | Metadata / issue-rotate / revoke, owner        |
| Join by invite | `POST /invite/:token/join`                                                       | Verified, authenticated user                   |
| Members        | `GET\|POST /:chatId/members`, `GET /:chatId/members/search`                      | Add by refs; search `q` 1–100                  |
| Member changes | `DELETE /:chatId/members/:userId`, `POST\|DELETE /:chatId/members/:userId/admin` | Owner-only remove/promote/demote               |
| Leave / delete | `POST /:chatId/leave`, `DELETE /:chatId`                                         | Non-owner leave; owner delete                  |
| Mute           | `PATCH /:chatId/mute`                                                            | Preset `8h\|7d\|forever\|null`, caller-private |

Shared messaging endpoints already integrated for direct chats (`GET /:chatId/messages`,
`POST /:chatId/messages`, media upload/send, `POST /:chatId/read`, `GET /`) apply to groups and channels
without new transport code. Channel posting is role-gated by the backend: owners/admins may create
top-level posts; subscribers may reply via `replyToMessageId` but cannot create parentless posts.

### 4.2 Current frontend state

- `features/chat/` owns auth-safe chat contracts, gateway/queries/commands, actions, store, hooks, and the polling transport. `ChatType` already includes `group` and `channel`; `Chat` carries `visibility`, `participants`, `muted`, and `muteExpiresAt`.
- `components/Chats/ChatRoom.tsx`, `components/Groups/GroupChats/GroupChats.tsx`, and `components/Channels/ChannelChats/ChannelChats.tsx` render "This chat type is not available yet."
- Creation/settings/member/invite/mute dialogs exist under `components/Groups/` and `components/Channels/` but call legacy services in `services/Group/` and `services/Channel/` through `lib/apiHandler.ts`.
- `hooks/useGroupMembers.ts`, `hooks/useChannelMembers.ts`, and `hooks/useUsers.ts` wrap legacy services. `useUsers` is used only by group/channel member pickers.
- `components/Chats/InfoChatBar.tsx` has commented-out group/channel dropdown wiring that must be restored.
- There is no `/invite/[token]` route. `middleware.ts` redirects all unauthenticated routes to `/login` with no return path.
- `tests/chat/legacy-removal.test.tsx` currently asserts the placeholder text exactly twice; it must be rewritten alongside the new room rendering.

### 4.3 Carried constraints

- Frontend-only changes; `backend/` stays read-only.
- No raw `fetch` outside `shared/server/http.ts` and `shared/client/http.ts`.
- No numeric IDs or JSON-content shims; UUIDs remain typed end to end.
- No new dependencies or new top-level folders; new code lives inside `features/chat/`, existing `components/`, `hooks/`, `app/`, and `tests/` trees.
- Commit only exact `Frontend/` paths. Pre-existing dirty root/backend files and untracked scratch stay untouched. No push or PR without approval.

## 5. Architecture

One managed-chat subsystem inside `features/chat/`:

| Layer    | Location                                                               | Responsibility                                                               |
| -------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Contract | `features/chat/contract/managed-chat.dto.ts`, `managed-chat.inputs.ts` | DTO/input Zod schemas mirroring backend fields                               |
| Domain   | `features/chat/domain/managed-chat.ts`                                 | UUID-typed `Member`, `InviteMeta`, `InviteIssue`, `MuteSetting`, `MemberRef` |
| Mapper   | `features/chat/contract/managed-chat.mapper.ts`                        | DTO → domain conversion                                                      |
| Server   | `features/chat/server/managed-chats.ts`                                | Gateway/query/command functions over `backendFetch`                          |
| Actions  | `features/chat/actions/managed-chats.ts`                               | `"use server"` action wrappers returning `ActionResult`                      |
| Client   | `features/chat/client/managed-chats.ts`                                | Hooks calling actions and reconciling the chat store                         |

The shared chat store, `useChats`, `useMessages`, `useChatActions`, `ChatSyncProvider`, and
`polling-transport.ts` remain the single owners of chat list, history, optimistic writes, read state, and
media sends. Managed-chat hooks reconcile through the existing store setters (`setChats`,
`setSelectedChat`) and a new `removeChat(chatId)` helper that clears `chats`, the selected chat when it
matches, and its `messagesByChat`/`cursorByChat`/`watermarkByChat` entries; they do not create a second
transport or a second message cache.

## 6. Contracts and domain

- `memberDtoSchema`: `userId` (UUID), `username`, `displayName`, `avatarKey: string | null`, `role: "member" \| "admin" \| "owner" \| "subscriber"`, `joinedAt` (ISO string).
- `inviteMetaDtoSchema`: `tokenHint` (4 chars), `createdAt`, `updatedAt`.
- `inviteIssueDtoSchema`: invite meta plus `token`, `url`, `rotated`.
- `muteSettingDtoSchema`: `chatId`, `muted`, `muteExpiresAt: string | null`.
- `memberRefSchema`: trimmed lowercase value that is either a UUID or `@`-optional username matching `^[a-z][a-z0-9_]{4,31}$`; no numeric IDs.
- Input schemas mirror backend bounds: title 1–128, description ≤280, `members` 1–256, query 1–100, limit 1–100, mute presets and visibility enum as above.
- Mappers preserve ISO timestamp strings (matching the existing `Chat`/`Message` domain), preserve nullable fields, and never invent missing values. `Chat` remains mapped by the existing `chat.mapper.ts`.

## 7. Server layer and actions

`features/chat/server/managed-chats.ts` exposes one function per endpoint in §4.1, each unwrapping the envelope and passing `cache: "no-store"`. `features/chat/actions/managed-chats.ts` exports:

| Action                                                         | Arguments                          | Result data                           |
| -------------------------------------------------------------- | ---------------------------------- | ------------------------------------- |
| `createGroupAction`                                            | `{ title, members: MemberRef[] }`  | `Chat`                                |
| `createChannelAction`                                          | `{ title, description? }`          | `Chat`                                |
| `subscribeChannelAction`                                       | `chatId`                           | `Chat`                                |
| `setVisibilityAction`                                          | `chatId, visibility`               | `Chat`                                |
| `getInviteAction` / `issueInviteAction` / `revokeInviteAction` | `chatId`                           | `InviteMeta` / `InviteIssue` / `void` |
| `joinByInviteAction`                                           | `token`                            | `Chat`                                |
| `listMembersAction` / `searchMembersAction`                    | `chatId` / `chatId, query`         | `Member[]`                            |
| `addMembersAction` / `removeMemberAction`                      | `chatId, refs` / `chatId, userId`  | `Member[]` / `void`                   |
| `setMemberRoleAction`                                          | `chatId, userId, promote: boolean` | `Member`                              |
| `leaveChatAction` / `deleteChatAction`                         | `chatId`                           | `void`                                |
| `setChatMuteAction`                                            | `chatId, preset`                   | `MuteSetting`                         |

Actions use the existing `toActionError` mapping and session-expiry handling from `features/chat`.

## 8. Client hooks and store reconciliation

`useManagedChats()` exposes the actions above as callbacks. Each successful mutation updates the shared
store predictably:

- create/subscribe/join: add or replace the returned `Chat` in `chats`, then select it.
- visibility/mute: replace the matching `Chat` in place.
- leave/delete: remove it from `chats`, clear `selectedChatRoom` if it was selected, and preserve `previousChatRoom` behavior used by the existing layout.
- member/role/invite operations: keep their own small hook state (`members`, `invite`, `pending`) and re-fetch the affected list; they do not add fields to the global store.

Failures leave store state unchanged and return the action error to the caller.

## 9. UI changes

- `components/Chats/ChatRoom.tsx`: render a shared managed-chat room for `group` and `channel` selections instead of the placeholder. `GroupChats`/`ChannelChats` become thin wrappers around that room so existing imports and tests keep working where practical.
- The managed room reuses existing message list/composer presenters from `PersonalChat`; channel subscribers see a reply-only composer, while owners/admins see the normal composer. The viewer role is derived from the member-list entry for the session user, not from ad hoc ID comparisons; compose is disabled until that entry resolves.
- `InfoChatBar.tsx`: restore group/channel dropdown wiring behind role checks.
- Creation/settings/member/leave/delete/invite/mute dialogs keep their markup and test selectors but call `useManagedChats`. Settings exposes only backend-backed capabilities: visibility, invite, roles, mute, leave, delete.
- Member selection replaces `useUsers` with a controlled input accepting one UUID or `@username` per row, matching `memberRefSchema`; duplicate/invalid refs are rejected locally before the action call.
- `MuteNotification.tsx` uses `setChatMuteAction` with the existing preset UI.
- `InviteLink.tsx` displays the `url` returned by `issueInviteAction` and copies it; it does not synthesize a URL from `token`.

## 10. Invite join and login return-to

- Add `app/invite/[token]/page.tsx`: a client page that validates the token parameter (1–128 characters), calls `joinByInviteAction`, shows a success or failure state, and routes to the app only on success. It never auto-retries or redirects on error.
- `middleware.ts`: for unauthenticated requests to `/invite/{token}`, redirect to
  `/login?next=/invite/{token}` and set a short-lived, httpOnly `invite_next` cookie to the same validated path. On the login page, a valid `next` is preserved for credential login and MFA verification; the OAuth callback route reads and clears the cookie and redirects to it after a successful exchange (or carries it into `/verification` for an MFA challenge).
- `next` validation accepts only same-origin relative paths beginning with `/invite/` with no `//`, backslash, scheme, or control characters; anything else falls back to `/`. The cookie is cleared after a successful redirect and never trusted as a destination from user-editable input.
- `login-form-container.tsx`, `verification-container.tsx`, and `app/api/auth/oauth/callback/route.ts` are the only auth files touched; credential, MFA, and OAuth login paths must all preserve a valid return-to.

## 11. Error handling

- All actions return `ActionResult`; backend `401` uses the existing session-expiry path, `403`/`404`/`409` and validation errors become readable toasts or page-level messages.
- Member/invite dialogs show action errors inline without closing, and keep previously loaded data intact.
- Invite page errors are explicit (invalid/expired token, already a member, auth required); no silent catch-and-redirect.
- Optimistic store changes are applied only after a successful action result; no rollback path is needed for lifecycle mutations.

## 12. Testing strategy

TDD per task, with these layers:

1. Contract tests for DTO/input schemas and mappers (bounds, nullable fields, ref validation).
2. Server tests mocking `backendFetch`, asserting exact endpoints, methods, bodies, and explicit `no-store`.
3. Action tests covering success and mapped error results for each action group.
4. Hook tests for store reconciliation (add/replace/remove/select) and unchanged state on failure.
5. Component tests preserving existing selectors for dialogs, member lists, invite copy, mute, and the managed room; channel subscriber vs owner/admin composer behavior.
6. Invite-page and return-to tests: signed-out middleware redirect, credential login, MFA verification, OAuth callback, cookie clearing, and rejection of off-origin `next` values.
7. Rewrite `tests/chat/legacy-removal.test.tsx` to assert real group/channel rendering and absence of legacy service imports.
8. Final gates from `Frontend/`: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`.

## 13. Risks and mitigations

| Risk                                           | Mitigation                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| No backend rename/description endpoint         | Settings UI exposes only implemented capabilities; no local-only persistence illusion.             |
| No global user search                          | UUID/`@username` ref input mirrors backend `groupMemberRefSchema`; validate locally.               |
| Channel posting permission mismatch            | UI derives composer mode from member role; backend remains authoritative and errors are surfaced.  |
| Open redirect via `next`                       | Strict relative-path validation plus httpOnly cookie; tests for absolute/protocol-relative values. |
| Legacy test churn                              | Preserve selectors and rewrite only assertions tied to placeholders or deleted services.           |
| Second cache/transport accidentally introduced | Managed hooks reuse `features/chat` store and transport; boundary tests assert no new singleton.   |
| Unverified-email errors on management actions  | Envelope error mapping surfaces `EMAIL_NOT_VERIFIED` through the existing action error path.       |

## 14. Planning constraints

- Stage only exact `Frontend/` paths; never `git add -A` at the repo root. Verify with `git diff --cached --name-only` before each commit.
- Do not stage pre-existing dirty `Frontend/package.json`, untracked `lib/utils.ts`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.superpowers/`, or any root/backend paths.
- Backend is read-only; no backend gates are part of frontend acceptance.
- No push and no PR without explicit approval.

## 15. Acceptance criteria

- Group and channel selection renders real history and working text/media compose; no "not available yet" placeholder remains for managed chats.
- All management actions in §7 work against the backend contract with `no-store` on every call.
- Invite links work for signed-in users and for signed-out users who log in via credentials, MFA, or OAuth.
- Legacy group/channel services and their member hooks are gone; no component imports `services/Group`, `services/Channel`, `useGroupMembers`, `useChannelMembers`, or `useUsers`.
- All three frontend gates pass, with no new boundary-rule suppressions or dependencies.
