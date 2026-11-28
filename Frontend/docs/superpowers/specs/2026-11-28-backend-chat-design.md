# Backend Chat — Core 1:1 Messaging Design Spec

**Date:** 2026-11-28
**Status:** Approved for planning (design sections 1–3 approved 2026-11-28)
**Scope:** `Frontend/` only. `backend/` is consumed as-is; no backend source, configuration, or migrations are changed by this slice.

## 1. Intent and success criteria

The auth refactor replaced mock auth with the real backend and left chat/message flows on the legacy `json-server`/`/api/v1` layer, numeric IDs, JSON-string message content, and a module-level Socket.IO singleton. This slice migrates **core one-to-one messaging** to the backend `/api/chats` API.

Success looks like:

1. The sidebar lists the signed-in user's real direct chats; selecting one loads its history, and send/edit/delete/forward/mark-read all use `/api/chats/:chatId/...`. `POST /api/chats` is implemented and tested as `openDirectAction`; a UI entry point for starting a brand-new chat waits for the contacts slice because no backend user-directory endpoint exists yet.
2. Chat and message identity is UUID-based throughout the frontend. Backend `body`, `replyToMessageId`, `forwardedFrom*`, `editedAt`, `deletedAt`, `readAt`, `unreadCount`, and keyset pagination are represented natively; no numeric-ID or JSON-content shims remain in chat code.
3. Tokens stay hidden. All backend calls use `backendFetch` from `shared/server/http.ts` with an explicit cache policy and the httpOnly-cookie access token. Server actions never return token-bearing values.
4. Realtime behavior is replaced by a typed polling transport built on `shared/client/socket.ts`. No `socket.io-client`, no direct browser `fetch`, and no new dependencies are introduced.
5. Legacy chat/message services and the legacy socket provider are removed. Group/channel/contact/global-search shells remain reachable but render safe empty states with no legacy chat API calls until their own slices.
6. Visible UI changes are limited to what the new data contract requires (UUID-based room types, backend message fields, read/unread indicators, empty states for deferred views). There is no redesign or Tailwind rework.
7. The approved gates pass: `npm test -- --runInBand --silent`, `npm run lint` (already scoped to `tests/` by `package.json`), and `npm run typecheck`. Boundary lint rules are never suppressed.

This spec extends `2026-11-26-frontend-api-refactor-design.md`; where that spec says "DOM unchanged", this chat slice permits the minimal data-driven UI changes listed above.

## 2. Current state (evidence)

- `services/Messages/index.ts` calls `${NEXT_SERVER_IP}api/v1/chats/${id}?page=&limit=` and returns `MessageTypeBE`, whose `id`, `senderId`, `receiverId`, `replyTo` and `participantId` are numbers and whose `content` is a JSON string.
- `services/Contacts/Contacts.ts` calls `${NEXT_SERVER_IP}api/v1/chats/my-chats` for `getChatsListtest()`; `provider/SocketProvider/SocketProvider.tsx` hydrates the module-singleton Zustand stores from that call and `getMessages`, and listens for legacy `message:receive`.
- `store/user.ts` owns `useSelectedChatRoom` and `useMessagesStore`, keyed by numeric `participantId`. `types/user.ts` defines `ChatRoom` with numeric `id` and `secondUser`; `types/Message.d.ts` defines the numeric/JSON message shapes.
- `utils/inputMessage.ts` and `components/Chats/InputMessage/*` build optimistic `MessageTypeBE` values and emit legacy `message:sent`. Placeholder edit/delete/forward handlers currently log to the console.
- `components/Chats/ChatRoom.tsx` switches on `personalChat`/`group`/`channel`; `components/Chats/ChatLayout.tsx` renders messages from `getChatMessage(selectedChatRoom.id)`.
- `app/page.tsx` calls `getViewerAction()` but casts the UUID viewer id to `number` before writing legacy `useWhoAmI`. `shared/client/session.tsx` already exposes a UUID `SessionUser` context that chat code should use instead.
- `shared/client/socket.ts` already defines `ChatSocketEvents` (`message:sent`, `message:receive`) and a pluggable `SocketTransport`; the only implementation is disconnected.
- Backend chat routes (`backend/src/modules/messages/web/routes/messages.router.ts`, documented in `backend/README.md`) are bearer-auth + verified-email, with no WebSocket server. Relevant direct-chat endpoints are listed in §5. Every response uses `{ success, data, message?, meta }`; history uses `meta.pagination.nextCursor`; `204` has no body.
- `react` is `18.3.1`, so no React `cache()` is used in this slice.

## 3. Decisions (agreed with the human partner)

| Decision       | Choice                                                                                                |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| Scope          | Core 1:1 messaging only: list/open direct chats, history, send/edit/delete/forward, mark read         |
| Type migration | Migrate backend UUID/structured types through store and UI; no adapter shims for numeric IDs          |
| UI constraint  | Minimal data-driven UI changes allowed; no visual redesign                                            |
| Freshness      | Poll the open chat (~5s) and the chat list (~15s), plus window focus                                  |
| Polling auth   | Server actions read the httpOnly access token; no client token and no proxy route handler             |
| Legacy cutover | Remove legacy chat/message services and Socket.IO singleton now; deferred views get safe empty states |
| Approach       | Dedicated `features/chat` slice + server actions + polling `SocketTransport`                          |

## 4. Architecture

### 4.1 Feature layout

Create `Frontend/features/chat/` following the auth slice's layer policy:

```text
features/chat/
  index.ts                 client-safe named exports for legacy UI/app consumers
  index.server.ts          server-only named exports for queries/commands consumed by app/
  domain/chat.ts           UUID Chat, ChatParticipant, Message, Paged<T>, pure helpers
  contract/chat.dto.ts     Zod wire schemas for chat/message views and pagination meta
  contract/chat.inputs.ts  validated action inputs (open/send/edit/forward/read)
  contract/chat.mapper.ts  DTO -> domain mapping only
  server/gateway.ts        backendFetch calls with explicit cache policy and token
  server/queries.ts        listChats, listMessages(cursor)
  server/commands.ts       openDirect, send/edit/delete/forward, markRead
  actions/chats.ts         "use server" ActionResult adapters
  client/chat-store.ts     Zustand store for selected chat/messages, keyed by UUID
  client/polling-transport.ts  SocketTransport implementation backed by actions
  client/chat-sync-provider.tsx installs/disposes the transport and polling timers
  client/hooks.ts          useChats, useMessages, useChatActions
  __tests__/               cross-layer tests
```

Every server file starts with `import "server-only"`; actions with `"use server"`; client files with `"use client"`. Filenames are kebab-case where the ESLint rule requires it (`chat.dto.ts`, `chat.inputs.ts`, `chat.mapper.ts` follow the existing `.dto/.inputs/.mapper` exemption). All exports are named; no `export *`, no default exports in `features/`/`shared/`, and no boundary-rule suppressions.

### 4.2 Contract and domain

- `chat.dto.ts` mirrors `backend/src/modules/messages/web/dto/message.openapi.ts`: `chatViewDtoSchema`, `chatListDtoSchema`, `messageViewDtoSchema`, `messageListDtoSchema`, and a pagination-meta schema exposing `nextCursor: string | null`. UUID regex accepts v7.
- `chat.mapper.ts` maps wire views to domain values without renaming semantics: `id`, `chatId`, `senderId` and reply/forward ids remain strings; `body`, `editedAt`, `deletedAt`, `readAt`, `type`, `unreadCount`, `participants`, and `media`/`mentions` nullability are preserved. It never produces a numeric id or a JSON `content` string.
- `domain/chat.ts` owns serializable types and pure helpers only: `displayNameFor(chat, viewerId)`, `isTombstone(message)`, `mergeMessages(current, incoming)`, and `nextCursorFrom(page)`. No Zod, React, fetch, `process`, or browser globals here.
- `contract/chat.inputs.ts` validates `{ participantId }`, `{ body, replyToMessageId? }`, `{ body }`, `{ targetChatId }`, and optional `{ messageId }` before actions call commands.

### 4.3 Server and actions

- `server/gateway.ts` is the only chat file that calls `backendFetch`. Every call passes `cache: "no-store"`; reads and writes pass `token` from `getAccessToken()` in `shared/server/auth.ts`. Missing token yields `UnauthorizedError` before the request.
- `server/queries.ts` and `server/commands.ts` contain no HTTP details: they call the gateway, parse DTOs, and return domain objects or `Paged<T>`.
- `actions/chats.ts` uses `ActionResult<T>`/`toActionError`, validates inputs, calls queries/commands, and returns only domain data. Tokens, raw envelopes, and backend `details` never cross the action boundary.
- `features/chat/index.ts` exports client-safe hooks/store/transport/domain types; `index.server.ts` exports server-only queries/commands when needed by `app/` screens.

### 4.4 Client, store, and socket seam

- `client/chat-store.ts` replaces the chat/message portion of `store/user.ts`: `selectedChatRoom: Chat | null`, `previousChatRoom`, `chats: Chat[]`, `messagesByChat: Record<string, Message[]>`, `cursorByChat: Record<string, string | null>`, and UUID-keyed setters/getters. It is created in the client layer, not imported from legacy `store/` by feature code.
- `app/page.tsx` provides `SessionContext` with the UUID `SessionUser` from `getViewerAction()` and removes the numeric cast for chat consumers. Remaining legacy `useWhoAmI` state may exist only for non-chat deferred shells until their own slices.
- `client/polling-transport.ts` implements `SocketTransport`: `connect()` starts bounded timers, `disconnect()` clears them and unsubscribes, `emit("message:sent", payload)` calls `sendMessageAction` and emits the returned message as `message:receive`, and `on("message:receive", handler)` registers listeners. The optimistic temporary message carries the payload's `clientId` so `mergeMessages` can replace it by server id.
- `client/chat-sync-provider.tsx` owns one transport instance, registers it via `setSocketTransport`, starts/stops polling when a direct chat is selected/unmounted, and also refreshes on window focus. Poll failures keep the last good state.
- Deferred media/sticker/GIF controls remain visually present but perform no legacy network call; media sending is a later slice.

### 4.5 UI and legacy removal

- Delete `services/Messages/index.ts`, the chat/message calls in `services/Contacts/Contacts.ts`, `lib/socket.ts`, and `provider/SocketProvider/SocketProvider.tsx`; remove the provider from the app shell.
- Reduce `store/user.ts` to non-chat state still used by deferred views; remove `MessageTypeBE` and numeric chat types from `types/Message.d.ts` and chat-related fields from `types/user.ts` once no consumer remains.
- `components/Chats/ChatRoom.tsx` switches on domain `Chat.type` (`direct` for 1:1); group/channel/secret branches render the safe empty state.
- `components/SideBar/ChatsList.tsx`, `components/Chats/ChatLayout.tsx`, and `components/Chats/InputMessage/*` consume `features/chat` public API hooks/actions. `components/Contacts/ContactsList.tsx` and `components/GlobalSearch/ContactsList.tsx` render safe empty states; they no longer call legacy chat/search services and will be wired to `openDirectAction` in a later contacts slice.
- Existing component tests are updated to UUID fixtures; no test selector, visible label, class name, or page route is removed except where a deferred view becomes an empty state.

## 5. Endpoint mapping

| Legacy call / UI action                              | Backend endpoint                                      | Notes                                                                                                             |
| ---------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `getChatsListtest()`                                 | `GET /api/chats`                                      | Returns `Chat[]`; sidebar uses participant display name/title, `unreadCount`, latest message body                 |
| `openDirectAction` (no UI entry point in this slice) | `POST /api/chats` with `{ participantId }`            | 200 existing / 201 new; returns the direct `Chat`; `USER_BLOCKED` disables the action; wired when contacts arrive |
| `getMessages({ id, page, limit })`                   | `GET /api/chats/:chatId/messages?limit=30&cursor=...` | Newest-first pages; `nextCursor` drives older-page loads; listing does not mark read                              |
| `sendMessageBE` / `InputMessage`                     | `POST /api/chats/:chatId/messages`                    | Body `{ body, replyToMessageId? }`; returns the created message view                                              |
| Placeholder edit                                     | `PATCH /api/chats/:chatId/messages/:messageId`        | Sender-only; updates body in store from action result                                                             |
| Placeholder delete                                   | `DELETE /api/chats/:chatId/messages/:messageId`       | 204; keep tombstone (`body: null`, `deletedAt`) in store                                                          |
| Placeholder forward                                  | `POST /api/chats/:chatId/messages/:messageId/forward` | `{ targetChatId }` chosen from loaded UUID chats; no numeric target ids                                           |
| Mark read on open/refresh                            | `POST /api/chats/:chatId/read`                        | Optional `{ messageId }`; watermark never moves backwards; updates `readAt`/`unreadCount` via refresh             |

No group/channel/invite/pin/draft/mention/media/secret-chat endpoints are called in this slice.

## 6. Data flow

### 6.1 Reads and history

`server action -> queries -> gateway -> backendFetch -> DTO parse -> mapper -> domain -> ActionResult -> client hook -> chat store -> component`.

The first history page is `limit=30` with no cursor. Backend returns newest first; the client reverses the page for display. "Load older" passes `meta.pagination.nextCursor` and prepends the parsed page. `nextCursor: null` disables further loading. Every read is `cache: "no-store"`.

### 6.2 Writes

`component callback -> client hook -> server action -> input validation -> command -> gateway -> backend -> domain message -> ActionResult -> store update`.

Send creates an optimistic domain message with a client-generated UUID `clientId`, emits `message:sent`, then calls `sendMessageAction`. On success, `mergeMessages` replaces the temporary message with the backend view. On failure, the optimistic message is removed and the action error is surfaced without exposing tokens or raw backend details.

### 6.3 Polling and presence

The polling transport refreshes the selected direct chat history (~5s) and chat list (~15s), plus a refresh on window focus. It diffs by `id`, `editedAt`, `deletedAt`, and `readAt`; new/changed messages emit `message:receive`, while list changes update `chats` and `unreadCount`. Timers are cleared on unmount or chat change. Poll failures are ignored for display but counted so repeated failures on focus can show a generic "reconnecting" hint without details.

### 6.4 Read receipts

Opening a chat and each successful poll call `markReadAction` with the latest visible message id. The returned watermark is merged into the chat/message state; the sidebar unread badge updates from the refreshed chat list. Listing history never advances the watermark on its own.

## 7. Error handling

- Actions convert `HttpError` and `ContractError` through `toActionError`; expected backend codes are user-visible: `UNAUTHORIZED` returns to login, `EMAIL_NOT_VERIFIED`/`NOT_CHAT_MEMBER`/`USER_BLOCKED`/`E2EE_NOT_ALLOWED` disables or empties the affected view, `NOT_FOUND` clears a stale selection, `RATE_LIMITED`/`CONFLICT` produce a retryable message.
- Invalid backend shapes throw `ContractError`; Zod issues are never rendered to users.
- A 401 during polling or a write clears session state through the existing auth flow; no token is retried from client storage.
- Optimistic writes are rolled back on failure; polling never clears the last good history or chat list.

## 8. Testing and verification

1. `contract/`: parse real-shaped chat/message fixtures, including uuidv7 ids, null bodies/tombstones, `replyToMessageId`, `forwardedFrom*`, `editedAt`, `readAt`, and `meta.pagination.nextCursor`; mapper tests assert no numeric ids or JSON `content`.
2. `server/`: mock `backendFetch`; assert exact paths, JSON bodies, token forwarding, and explicit `no-store` on every call; assert DTO parse failures become `ContractError`.
3. `actions/`: mock commands; cover validation errors, unauthorized, and assert `JSON.stringify(result)` contains no token-bearing fields.
4. `client/`: store tests use UUID keys and verify optimistic replacement plus tombstone handling; polling-transport tests use fake timers and mocked actions to verify diffing, event emission, and cleanup.
5. Component tests update fixtures to backend shapes and verify minimal UI changes: `direct` room branch, message body rendering, tombstone/edited/forwarded markers, unread badge, and deferred empty states. Query by role/test id, not snapshots.
6. Gates after each step and at completion: `npm test -- --runInBand --silent`, `npm run lint` (scoped to `tests/`), and `npm run typecheck`. No boundary-rule suppressions and no raw `fetch` outside `shared/server/http.ts` and `shared/client/http.ts`.

## 9. Risks and mitigations

| Risk                                                          | Mitigation                                                                                                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend has no realtime server                                | Typed polling transport preserves component event contracts; no Socket.IO dependency                                                                  |
| Server actions are POST-only and called frequently by polling | Poll intervals are bounded; reads exempt from the messages write limiter; no token in client                                                          |
| Removing legacy services breaks group/channel/contact views   | Those shells keep rendering but use safe empty states with no chat API calls; later slices migrate them                                               |
| UUID viewer id was previously cast to number                  | Chat consumes `useSession()`/`SessionContext`; cast remains only in legacy non-chat shells until migrated                                             |
| Keyset pages are newest-first while UI expects oldest-first   | Explicit reverse on first page and prepend on older pages; cursor stored per chat UUID                                                                |
| Optimistic send may collide with polling                      | `clientId` replacement and id-based diffing prevent duplicates; failures roll back                                                                    |
| Pagination cursor for a chat can go stale after new messages  | Cursor is derived from the last returned id; poll refresh replaces the current page and does not extend an in-progress older-page chain automatically |

## 10. Out of scope

- Backend changes, new realtime/Web Push server, or database migrations.
- Groups, channels, invites, roles, secret chats, media upload, stickers/GIF sends, mentions, pins, drafts, self-destruct, mute, message search, and notifications.
- Visual redesign, new Tailwind classes, or new dependencies.
- Migration of contacts/global-search data sources; their list views stay empty until their own slices, and `openDirectAction` remains available for wiring then.
- Auth deferred minors and credential rotation, which are tracked separately.

## 11. Planning constraints

- Do not stage or commit dirty root/backend files, pre-existing untracked frontend files, or `.superpowers/` scratch. Commit only `Frontend/` paths for implementation.
- Keep `backend/` read-only for this slice; do not run backend gates as part of frontend acceptance.
- No new top-level frontend layer folders. Use the existing `features/`, `shared/`, `components/`, `app/`, and `tests/` structure.
- Every `backendFetch` call must declare a cache policy. Every action must return domain data only.
- The implementation plan should sequence: contracts/domain -> server gateway/queries/commands -> actions -> client store/transport/hooks -> UI wiring -> legacy removal -> characterization/test updates -> gates.
