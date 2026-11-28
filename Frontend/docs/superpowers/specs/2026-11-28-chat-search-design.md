# Chat search design

Date: 2026-11-28

## 1. Context

The direct-chat backend integration and managed groups/channels work are merged. The living follow-up
backlog still lists “search” among deferred areas, and the sidebar contains an unwired search input
plus Contacts and Global Search panels that render only empty states.

The backend exposes `GET /api/chats/:chatId/messages/search`, but it has no contacts graph, no global
user search, and no public group/channel title search. A literal global search would therefore require
backend changes. The user chose to narrow this feature to **chat-only message search** in the open
conversation, leaving Contacts and Global Search as explicit empty states.

## 2. Goals and success criteria

1. A user can search the current chat from the chat header by text or media caption.
2. Results come from the existing backend search endpoint, not from a local filter of loaded messages.
3. Results paginate with the backend cursor and show explicit loading, empty, error, and end-of-results
   states.
4. Selecting a result scrolls to and briefly highlights the message when it is already in loaded
   history; if it is not loaded, the result remains visible with an “outside loaded history” note.
5. Search is disabled for secret chats, which the backend rejects with `E2EE_NOT_ALLOWED`.
6. Implementation stays frontend-only in `Frontend/`, with no new dependencies and no new backend
   contracts.
7. Acceptance gates pass: `npm test -- --runInBand --silent`, `npm run lint`, and `npm run typecheck`
   from `Frontend/`.

## 3. Non-goals

- Contacts graph, global user search, and global public group/channel search.
- Re-enabling the commented-out sidebar search input.
- Auto-loading history until an out-of-page result becomes available.
- Signed-URL refresh for search-result media.
- Backend changes, database migrations, or new environment configuration.
- Searching deleted, expired, system, or secret-chat messages.

## 4. Constraints and assumptions

- The backend search query accepts `q` (1–200 trimmed characters), `limit` (1–100, default 30), and an
  optional `cursor` UUID. Cursor values map to the repository’s `beforeId`.
- The backend returns a keyset page newest-first under the existing response envelope with
  `meta.pagination.nextCursor`.
- Backend search filters to active `text` and `media` messages, excludes `deletedAt` and expired
  self-destruct messages, and matches message bodies and media captions with English full-text search.
- Frontend layering remains: contract → server gateway/query → server action → client hook → component.
- All backend calls continue to go through `backendFetch`/`backendFetchEnvelope` with explicit
  `cache: "no-store"`. Raw `fetch` remains confined to `shared/server/http.ts` and
  `shared/client/http.ts`.
- IDs and timestamps remain UUID strings and ISO strings; no numeric-id or JSON-content shims.

## 5. Architecture and data flow

### 5.1 Contract

Add `searchMessagesInputSchema` to `features/chat/contract/chat.inputs.ts`:

- `chatId`: UUID string.
- `q`: trimmed string, 1–200 characters.
- `cursor`: optional UUID string.

The page size is fixed internally at 30; users do not supply `limit`. Export the inferred
`SearchMessagesInput` type.

No new message DTO or mapper is introduced. Search responses reuse `messageListDtoSchema`,
`paginationMetaDtoSchema`, `toMessage`, and the existing `Paged<Message>` domain type.

### 5.2 Server gateway and query

Add `searchMessages(chatId, q, cursor?): Promise<Paged<Message>>` to
`features/chat/server/gateway.ts`. It builds the query with `URLSearchParams` as:

```text
/api/chats/{chatId}/messages/search?q={encoded q}&limit=30[&cursor={cursor}]
```

It calls `backendFetchEnvelope` through the existing `request()` helper so every call carries the
bearer token and `cache: "no-store"`. Data is parsed with `messageListDtoSchema`, mapped with
`toMessage`, and metadata is parsed with `paginationMetaDtoSchema` using the existing
`{ pagination: { nextCursor: null } }` fallback when `meta` is absent. Invalid shapes throw
`ContractError`.

Expose the gateway through `features/chat/server/queries.ts` as `searchMessagesPage`.

### 5.3 Action

Add `searchMessagesAction(input: SearchMessagesInput): Promise<ActionResult<Paged<Message>>>` to
`features/chat/actions/chats.ts`. It parses the input, calls `searchMessagesPage`, and uses the
existing `toActionFailure` behavior: Zod errors become `VALIDATION`, and other failures pass through
`toActionError`. The result contains only domain data; no token or backend response detail is exposed.
Export the action from `features/chat/index.ts`.

### 5.4 Client hook

Add `features/chat/client/use-chat-search.ts`. State is room-local, not in `useChatStore`, because a
search session is transient and tied to the currently open chat. The hook exposes:

- `isOpen`, `query`, `results`, `nextCursor`, `status` (`idle` | `loading` | `ready` | `error`),
  `error`, and `highlightedMessageId`.
- `setQuery`, `submit`, `loadMore`, `open`, `close`, and `jumpTo(messageId)`.

`submit` trims the query, ignores blank input, sets `isOpen`, clears prior results and cursor, and
requests page 1. `loadMore` uses the latest `nextCursor` and appends deduplicated results by message
id. Responses are accepted only when
the chat id still matches and the request sequence is current; stale responses are ignored. Changing
`chatId` or unmounting resets state and invalidates in-flight responses.

`jumpTo(messageId)` checks `useChatStore.getState().getMessages(chatId)`. When found, it sets
`highlightedMessageId`, closes search, and lets `ChatLayout` scroll to the row. When not found, it
keeps search open and marks that result row with an “outside loaded history” note; no history fetch is
started.

## 6. Components and UI

### 6.1 Header control

`components/Chats/InfoChatBar.tsx` gains optional search props: value, change handler, submit handler,
close handler, busy flag, and an optional disabled reason. When supplied, it renders a compact input
with search and close controls in the right-hand action area before the existing call/dropdown icons.
Existing callers that do not pass these props render exactly as today.

`components/PersonalChat.tsx` and `components/Chats/ManagedChatRoom.tsx` instantiate
`useChatSearch(chat.id)` and pass the control into `InfoChatBar`. For `chat.type === "secret"`, they
pass a disabled control with the reason “Search is unavailable in secret chats”; no action is invoked.

### 6.2 Results view

Add `components/Chats/ChatSearchResults.tsx`. It renders:

- one row per result with sender display name (participant display name with sender-id fallback),
  ISO timestamp, and body or media caption text;
- a “Load more” button while `nextCursor` is non-null;
- explicit rows for empty results, request errors, and the end of results;
- an “outside loaded history” note on a result selected by `jumpTo` when the message is not loaded.

While search is open, the room renders `ChatSearchResults` in place of `ChatLayout`. Closing search
returns to the normal message list.

### 6.3 Shared message presentation and highlight

Extract the existing `presentationalFields` helper from `ChatLayout.tsx` into a small module under
`components/Chats/` so both history and result rows render the same body/media preview fields.
`ChatLayout` gains an optional `highlightedMessageId` prop, adds `data-message-id` to each row, and
scrolls the highlighted row into view with a brief visual highlight. Highlight state is transient and
cleared by the room after the jump.

## 7. Error handling and edge states

| Condition                                             | Behavior                                                                                           |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Blank or whitespace query                             | No request; submit remains disabled.                                                               |
| Secret chat                                           | Search control disabled with an explanatory reason; no request.                                    |
| Loading                                               | Submit and load-more disabled; current results remain visible during pagination.                   |
| No matches                                            | “No messages found” row; cursor is null.                                                           |
| `UNAUTHORIZED`                                        | Existing `handleChatUnauthorized` flow.                                                            |
| `NOT_CHAT_MEMBER`, `USER_BLOCKED`, `E2EE_NOT_ALLOWED` | Inline “Search is unavailable for this chat”; no raw backend code shown.                           |
| `RATE_LIMITED`, `CONFLICT`                            | Inline generic retryable message in the results pane plus one toast via the existing toast helper. |
| Invalid backend shape                                 | `ContractError` becomes a generic action error through `toActionFailure`.                          |
| Stale response                                        | Ignored when chat id or request sequence no longer matches.                                        |
| Result outside loaded history                         | Result row stays visible with an explanatory note; no automatic history load.                      |

## 8. Testing and verification

1. Contract tests: valid `chatId`/`q`/`cursor`; reject blank, overlong, malformed UUID, and malformed
   cursor.
2. Gateway tests: mock `backendFetchEnvelope`; assert exact encoded path, `limit=30`, optional cursor,
   bearer token, `cache: "no-store"`, DTO mapping, `nextCursor` fallback, and `ContractError` on bad
   shape.
3. Action tests: mock the query; assert success data, validation errors, mapped backend errors, and that
   serialized results contain no token fields.
4. Hook tests: page 1 submit, `loadMore` dedupe, stale/chat-change reset, empty/error states, and both
   jump outcomes.
5. Component tests: header control presence and secret-chat disablement; text and media-caption result
   rows; empty/error/load-more states; loaded result click highlights and closes; unloaded result click
   shows the note; `ChatLayout` still renders history with the new optional prop.
6. Gates from `Frontend/`: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`.

## 9. Risks and mitigations

| Risk                                        | Mitigation                                                                                               |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Search cursor goes stale after new messages | Cursor comes from the backend response; a new submit starts a fresh page 1.                              |
| Result rendering diverges from history      | Share `presentationalFields` between `ChatLayout` and `ChatSearchResults`.                               |
| Jump target is not in loaded history        | Keep the result visible with an explicit note instead of silently failing or fetching unbounded history. |
| Expired media signed URLs                   | Signed-URL refresh remains out of scope; reuse the URL returned by search.                               |
| Out-of-order responses                      | Request sequence and chat-id checks discard stale results.                                               |

## 10. Planning constraints

- Commit only exact `Frontend/` paths; do not stage `.superpowers/`, `backend/`, or root-level files.
- No new top-level frontend layer folders; work within `features/`, `components/`, `shared/`, `app/`, and
  `tests/`.
- No new dependencies and no boundary-rule suppressions.
- Keep `backend/` read-only and do not run backend gates as part of frontend acceptance.
- Leave `Frontend/docs/superpowers/follow-ups.md` unchanged during implementation; backlog status
  updates happen only after the feature is complete and accepted.
