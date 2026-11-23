# Design — group/channel member search (Phase 3.6)

## 1. Context and intent

Phase 2.8 delivered `GET /api/chats/:chatId/messages/search`, a keyset-paginated
full-text search over message bodies and media captions. That route already
applies to every non-secret chat, including groups and channels, so the
“messages” half of roadmap item 3.6 is already satisfied.

Phase 3.6 therefore adds the missing half: searching the active members of a
group or channel the caller already belongs to. It must not become global user
discovery (Phase 7.1/7.2) and must not change group privacy, invite links,
roles, or message search behavior.

Confirmed with the human partner:

- Scope is in-chat member search only.
- The original implementation used an in-memory filter over active member
  summaries. On 2026-11-23 the human partner approved a performance redesign:
  filtering and limiting now happen in PostgreSQL through
  `ChatMemberRepository.searchActiveMembers`, which joins `chat_members` to
  `users`. The public contract is unchanged; there is still no new core port.
- Message search remains the existing Phase 2.8 route; no second message-search
  endpoint is introduced.

## 2. Goals

- Let an active member of a group or channel find other active members by a
  case-insensitive substring of `username` or `displayName`.
- Preserve the existing response envelope, schema, authorization, and error
  behavior of `GET /api/chats/:chatId/members`.
- Keep the change inside the `messages` module and its existing core ports.
- Document clearly that message search for groups/channels already exists.

## 3. Confirmed decisions

- New route: `GET /api/chats/:chatId/members/search`.
- New operation id: `chats.searchGroupMembers`.
- Query parameters: `q` (trimmed, 1–100 characters) and `limit` (integer,
  1–100, default 30). No cursor or `meta.pagination` in this phase.
- Response: the existing `GroupMemberListResponse` success envelope, which wraps
  an array of the existing `GroupMember` schema. No new public schema id.
- Middleware: `requireAuth` and `requireVerifiedEmail`, matching
  `listGroupMembers`. No rate-limiter change.
- Matching: lowercase `q` and lowercase `username`/`displayName`; substring
  match; `null` usernames are skipped; membership order is preserved; results
  are capped at `limit`.
- Authorization: reuse `MessagingPolicy.requireManagedChat` and
  `MessagingPolicy.requireMember`, exactly as `GroupService.listMembers` does.
- No migration, no new module binding, no new error code, no configuration or
  `.env.example` change.

## 4. Non-goals

- No global search of public groups/channels by title or description
  (Phase 7.1).
- No global user search by email, phone, or arbitrary non-member users
  (Phase 7.2).
- No new message-search endpoint, filter, cursor format, or FTS change.
- No pagination metadata, sorting controls, role filters, or admin-only search.
- No change to group size limits, channel subscriber caps, invite links,
  visibility, or forwarded-message attribution.

## 5. Architecture overview

The request flows through the same layers as the existing member list:

1. `MessagesRouter` registers the new literal `/:chatId/members/search` route
   after `GET /:chatId/members` and before `/:chatId/members/:userId` routes, so
   `search` is never parsed as a user id.
2. `GroupController.searchMembers` validates `req.params` with
   `chatParamsSchema` and `req.query` with `searchGroupMembersQuerySchema`,
   resolves the caller from `req.user`, and delegates to
   `GroupService.searchMembers`.
3. `GroupService.searchMembers` authorizes the managed chat and active caller
   membership, then delegates to `ChatMemberRepository.searchActiveMembers`,
   which filters, orders, and caps matching members in PostgreSQL and returns
   hydrated records that the service maps to `GroupMemberView`.
4. `GroupController` maps the views with the same presenter method used by
   `listMembers` and returns them via the injected `ApiResponse.list`.

Only the `messages` module changes. `UserSummaryReader` remains a core port
implemented by the auth module; no auth data layer is imported.

## 6. Components and contracts

### 6.1 Query schema

`src/modules/messages/web/dto/message.schemas.ts` gains:

```ts
export const searchGroupMembersQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export type SearchGroupMembersQuerySchema = z.infer<
  typeof searchGroupMembersQuerySchema
>;
```

This schema is the single source of truth for both OpenAPI documentation and
controller validation.

### 6.2 OpenAPI contract

`src/modules/messages/web/dto/message.openapi.ts` gains a `searchGroupMembers`
contract with:

- `operationId: 'chats.searchGroupMembers'`
- tags: `['Chats']`, matching `listGroupMembers`
- summary: “Search active group or channel members”
- `request`: `chatParamsSchema` plus `searchGroupMembersQuerySchema`
- `200`: `groupMemberListResponse`
- documented failure responses: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`,
  `403 EMAIL_NOT_VERIFIED`, `403 NOT_CHAT_MEMBER`, `404 NOT_FOUND`

No new response component is created. The registry already rejects duplicate
operation ids at boot.

### 6.3 Router

`src/modules/messages/web/routes/messages.router.ts` registers:

```ts
routes.get(
  '/:chatId/members/search',
  messageContracts.searchGroupMembers,
  this.requireAuth.handle,
  this.requireVerifiedEmail.handle,
  (req, res, next) =>
    req.container
      .get<GroupController>(MESSAGES_TYPES.GroupController)
      .searchMembers(req, res, next),
);
```

It is placed directly after `GET /:chatId/members` and before the
`/:chatId/members/:userId` DELETE/POST routes.

### 6.4 Controller

`GroupController` gains `searchMembers: RequestHandler`, which parses the two
schemas, calls `GroupService.searchMembers(userId, chatId, q, limit)`, maps each
result with the existing private `present()` method, and calls
`this.response.list(res, presenters)`.

### 6.5 Service

`GroupService` gains:

```ts
async searchMembers(
  viewerId: string,
  chatId: string,
  query: string,
  limit: number,
): Promise<GroupMemberView[]>;
```

It reuses `toMemberViews` and adds a small private matching helper. It must not
duplicate authorization or summary hydration logic already in `listMembers`.

## 7. Behavior

- Only active memberships are considered; the search query excludes
  `left_at IS NOT NULL`.
- Matching is case-insensitive through PostgreSQL `ILIKE`; unaccented matching
  is not required. `%`, `_`, and `\` in `q` are escaped so they are literal.
- Both `username` and `displayName` are searched. A `null` username never
  matches. Duplicate matches from both fields count once.
- Results are ordered by `joined_at, user_id` (oldest membership first) and
  capped by `limit` in the same SQL query.
- The caller can match themselves.
- An empty result is a successful `200` with `data: []`.
- A channel owner or admin can search subscribers because they are active
  members; a non-member cannot.

## 8. Errors

No new error codes, classes, or mapper entries are introduced.

| Condition | Result |
| --- | --- |
| Missing, blank, or overlong `q`; invalid `limit` | `400 VALIDATION_ERROR` with Zod details |
| No authenticated principal | `401 UNAUTHORIZED` |
| Authenticated but unverified email | `403 EMAIL_NOT_VERIFIED` |
| Chat is not a group/channel | `404 NOT_FOUND`, identical to `listMembers` |
| Caller is not an active member | `403 NOT_CHAT_MEMBER`, identical to `listMembers` |
| Unexpected failure | existing global error handler and `ErrorMapper` behavior |

## 9. Testing

### 9.1 Unit tests

Extend `tests/unit/group.service.test.ts`:

- `searchMembers` calls `requireManagedChat` and `requireMember`.
- Case-insensitive substring matching works against both `username` and
  `displayName`.
- A `null` username does not throw and does not match.
- Order is preserved and `limit` caps the result.
- An empty `q` is not tested at the service layer; it is a Zod/controller
  concern.

### 9.2 Integration tests

Add `tests/integration/messages/group-member-search.test.ts` using `TestApp`
and `MessagingApiFixture`:

- Owner creates a group with members whose usernames/display names vary by
  case; `GET /api/chats/:chatId/members/search?q=<term>` returns only matching
  active members.
- Search works for a channel owner over subscribers.
- `q` missing or blank returns `400 VALIDATION_ERROR`.
- `limit=1` returns one member.
- Unauthenticated request returns `401 UNAUTHORIZED`.
- Unverified caller returns `403 EMAIL_NOT_VERIFIED`.
- Non-member caller receives the same `403 NOT_CHAT_MEMBER` as `listMembers`.
- A member who left is omitted.
- The existing `GET /api/chats/:chatId/messages/search` route still returns
  matches for the same group/channel, proving the messages half of 3.6 needs no
  new endpoint.

### 9.3 Full verification

Run `npm run typecheck`, `npm run build`, `npm run db:check`, and `npm test`.
`npm run lint` is expected to remain red only on the known pre-existing
`tests/unit/is-prime.test.ts` errors and `self-destruct-timer.ts` warning; all
changed paths must be Biome-clean.

### 9.4 Live smoke

Start the compiled `dist/src/index.js` with the same fixed
`ACCESS_TOKEN_PRIVATE_KEY` used by the token seeder, then verify:

- `GET /api/openapi.json` contains `chats.searchGroupMembers` and the
  `searchGroupMembersQuerySchema` query parameters.
- Authenticated owner obtains a `200` with a filtered member list.
- Invalid `q` returns `400 VALIDATION_ERROR`.
- Non-member caller receives `403 NOT_CHAT_MEMBER`.
- Existing `GET /api/chats/:chatId/messages/search` still returns `200` for the
  same group.

Stop the API, delete temporary users, and stop Docker services started for the
smoke.

## 10. Documentation and operations

- `README.md` messaging route table gains the new route and operation id.
- Add a short note next to the message-search route that it already covers
  groups and channels, so roadmap item 3.6 adds only member search.
- Document the case-insensitive username/display-name matching, `limit`
  default/cap, literal wildcard handling, and the database-side filter.
- No configuration, `.env.example`, migration, or new error-code documentation
  changes.

## 11. Risks and future work

- SQL-side filtering and limiting no longer transfer all active members or
  hydrate every user summary in the API. The query still scans the chat's
  membership set and the `users` table in the worst case (rare/no match), so
  latency grows with channel size; measured 72.6 ms for a 50,000-member channel
  and 0.48 ms for a 200-member channel in a 50,000-user database.
- A follow-up may add `pg_trgm` GIN indexes on `lower(username)` and
  `lower(display_name)` plus `EXPLAIN` verification for index-driven substring
  matching. That requires a migration and its own spec/plan.
- The public contract deliberately stays simple so Phase 7.2 can introduce a
  core user search port without a breaking API change.
- No accent-insensitive or username-prefix-only behavior is promised. The
  contract is a simple lowercase substring match.
- No pagination cursor is exposed; clients needing more than 100 matches must
  refine `q`.

## 12. Acceptance criteria

- The new route is documented in OpenAPI and reachable only through
  `DocumentedRouter` with the operation id `chats.searchGroupMembers`.
- Unit and integration tests listed above pass.
- Existing `listGroupMembers` and `chats.searchMessages` behavior is unchanged.
- Full verification meets Section 9.3.
- Live smoke meets Section 9.4 and all temporary processes/users/services are
  cleaned up.
- `plan.md` is updated only after implementation; it stays gitignored.
