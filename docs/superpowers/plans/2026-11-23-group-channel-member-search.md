# Group/channel member search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an in-chat, case-insensitive member search for groups and channels while confirming the existing per-chat message search already satisfies the messages half of Phase 3.6.

**Architecture:** Add a query schema and `chats.searchGroupMembers` contract, register a literal `/:chatId/members/search` route before the `/:chatId/members/:userId` routes, and implement `GroupService.searchMembers` as an in-memory filter over the same active membership and user-summary data used by `listMembers`. No database, port, error model, or configuration changes are needed.

> **Superseded on 2026-11-23:** the human partner approved a performance redesign for very large channels. `GroupService.searchMembers` now calls `ChatMemberRepository.searchActiveMembers`, which filters, orders, and limits in PostgreSQL via a `chat_members` → `users` join with escaped `ILIKE`; the in-memory filter and bulk `findSummaries` call are gone. Public behavior, error codes, and configuration are unchanged. The committed spec records the current approach.

**Tech Stack:** Node 24, TypeScript 7.0.2, ESM, Express 5, Inversify 8 child containers, Zod, Drizzle ORM, Vitest/Supertest, Biome, pino, OpenAPI 3.1 via DocumentedRouter.

**Spec:** `docs/superpowers/specs/2026-11-23-group-channel-member-search-design.md` (commit `a71faa0`).

## Global Constraints

- Execute inline on local `main`. Do not create a worktree, branch, subagent, or push.
- `plan.md` is gitignored and must never be committed; update it only at the end of Task 3.
- Preserve all existing routes, operation ids, public error codes, group/channel behavior, `group_invites` physical naming, and `GroupInvite*` public schema ids/codes.
- Add no migration, no new module binding, no new config value, no `.env.example` change, and no new public error code.
- Reuse `GroupMember` / `GroupMemberListResponse` and `ApiResponse.list`; do not create a new response schema id.
- `npm run lint` is expected to remain red only on the pre-existing `tests/unit/is-prime.test.ts` errors and `self-destruct-timer.ts` warning; all changed paths must be Biome-clean.
- Because lint is red at baseline, run the other gates individually rather than as one `npm run verify`.

## Review Focus

- **Non-member access:** a non-member must receive the same `403 NOT_CHAT_MEMBER` as `listMembers` and must not see any member data — pinned by the non-member integration test in Task 2.
- **Left members:** users who left a group or channel must be omitted — pinned by the left-member integration test in Task 2.
- **Case-insensitive dual-field matching:** lowercase `q` must match lowercase `username` or `displayName`, and a `null` username must not throw — pinned by the unit tests in Task 1.
- **Limit and validation:** `limit` must cap results and invalid `q`/`limit` must return `400 VALIDATION_ERROR` — pinned by Task 1 unit tests and Task 2 integration tests.
- **Route ordering:** `/:chatId/members/search` must be registered before `/:chatId/members/:userId` so `search` is never parsed as a UUID — pinned by the route/OpenAPI integration test in Task 2.

---

### Task 1: Add `GroupService.searchMembers`

**Files:**
- Modify: `src/modules/messages/logic/group.service.ts`
- Test: `tests/unit/group.service.test.ts`

**Interfaces:**
- Consumes: existing `MessagingPolicy.requireManagedChat(chatId)`, `MessagingPolicy.requireMember(chatId, userId)`, `ChatMemberRepository.listByChat(chatId)`, `UserSummaryReader.findSummaries(userIds)`, and existing private `toMemberViews(memberships)`.
- Produces: `GroupService.searchMembers(viewerId: string, chatId: string, query: string, limit: number): Promise<GroupMemberView[]>`.

- [ ] **Step 1: Write failing unit tests**

Append these tests inside the existing `describe('GroupService', ...)` block in `tests/unit/group.service.test.ts`:

```ts
  it('searches active member usernames and display names case-insensitively', async () => {
    const { service, members, users, policy } = makeService();
    members.listByChat.mockResolvedValue([
      membership(OWNER, 'owner'),
      membership(GUEST, 'member'),
      membership(HEX_GUEST, 'subscriber'),
    ]);
    users.findSummaries.mockResolvedValue([
      { id: OWNER, username: 'owner', displayName: 'Boss', avatarKey: null },
      { id: GUEST, username: 'ALICE', displayName: 'Alice Smith', avatarKey: null },
      { id: HEX_GUEST, username: null, displayName: 'Bob Jones', avatarKey: null },
    ]);

    await expect(service.searchMembers(OWNER, chat().id, 'alice', 30)).resolves.toMatchObject([
      { userId: GUEST, username: 'ALICE', displayName: 'Alice Smith' },
    ]);
    await expect(service.searchMembers(OWNER, chat().id, 'JONES', 30)).resolves.toMatchObject([
      { userId: HEX_GUEST, displayName: 'Bob Jones' },
    ]);
    expect(policy.requireManagedChat).toHaveBeenCalledWith(chat().id);
    expect(policy.requireMember).toHaveBeenCalledWith(chat().id, OWNER);
  });

  it('preserves membership order, skips null usernames, and caps results with limit', async () => {
    const { service, members, users } = makeService();
    members.listByChat.mockResolvedValue([
      membership(OWNER, 'owner'),
      membership(GUEST, 'member'),
      membership(HEX_GUEST, 'subscriber'),
    ]);
    users.findSummaries.mockResolvedValue([
      { id: OWNER, username: null, displayName: 'Alpha', avatarKey: null },
      { id: GUEST, username: 'beta', displayName: 'Beta', avatarKey: null },
      { id: HEX_GUEST, username: 'gamma', displayName: 'Gamma', avatarKey: null },
    ]);

    await expect(service.searchMembers(OWNER, chat().id, 'a', 2)).resolves.toMatchObject([
      { userId: OWNER, displayName: 'Alpha' },
      { userId: GUEST, displayName: 'Beta' },
    ]);
  });
```

`membership()`, `makeService()`, `chat()`, `OWNER`, `GUEST`, and `HEX_GUEST` are already defined in the file.

- [ ] **Step 2: Run the tests to verify they fail**

Run:

```bash
npx vitest run tests/unit/group.service.test.ts
```

Expected: FAIL with `TypeError: service.searchMembers is not a function`.

- [ ] **Step 3: Implement the service method**

Add this method to `GroupService`, directly after `listMembers`:

```ts
  async searchMembers(
    viewerId: string,
    chatId: string,
    query: string,
    limit: number,
  ): Promise<GroupMemberView[]> {
    await this.policy.requireManagedChat(chatId);
    await this.policy.requireMember(chatId, viewerId);

    const needle = query.toLowerCase();
    const members = await this.toMemberViews(await this.members.listByChat(chatId));

    return members
      .filter(
        (member) =>
          member.displayName.toLowerCase().includes(needle) ||
          (member.username?.toLowerCase().includes(needle) ?? false),
      )
      .slice(0, limit);
  }
```

Do not change `listMembers`; both methods call the existing private `toMemberViews`.

- [ ] **Step 4: Run the tests to verify they pass**

Run:

```bash
npx vitest run tests/unit/group.service.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/messages/logic/group.service.ts tests/unit/group.service.test.ts
git commit -m "feat(chats): search group and channel members"
```

---

### Task 2: Expose the search endpoint

**Files:**
- Modify: `src/modules/messages/web/dto/message.schemas.ts`
- Modify: `src/modules/messages/web/dto/message.openapi.ts`
- Modify: `src/modules/messages/web/group.controller.ts`
- Modify: `src/modules/messages/web/routes/messages.router.ts`
- Test: `tests/integration/messages/group-member-search.test.ts`

**Interfaces:**
- Consumes: `GroupService.searchMembers(viewerId, chatId, query, limit)` from Task 1.
- Produces: `GET /api/chats/:chatId/members/search?q=<term>&limit=<n>` with operation id `chats.searchGroupMembers`, query type `SearchGroupMembersQuerySchema`, and `GroupMemberListResponse`.

- [ ] **Step 1: Write the failing integration test file**

Create `tests/integration/messages/group-member-search.test.ts` with this complete content:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Group/channel member search', () => {
  let app: TestApp;
  let fixture: MessagingApiFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    fixture = new MessagingApiFixture(app);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    fixture.auth.emails.clear();
  });

  const search = (headers: Record<string, string>, chatId: string, q: string, limit?: number) =>
    app.request
      .get(`/api/chats/${chatId}/members/search`)
      .set(headers)
      .query({ q, ...(limit === undefined ? {} : { limit }) });

  it('finds active group members by username or display name, case-insensitively', async () => {
    const [owner, alice, bob] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Alice'),
      await fixture.verifiedUser('Bob'),
    ];
    await fixture.setUsername(owner, 'owner');
    await fixture.setUsername(alice, 'ALICE');
    await fixture.setUsername(bob, 'bobby');
    const groupId = await fixture.createGroup(owner.headers, 'Team', [alice.id, bob.id]);

    const byUsername = await search(owner.headers, groupId, 'alice');
    expect(byUsername.status).toBe(200);
    expect(byUsername.body.data).toMatchObject([
      { userId: alice.id, username: 'ALICE', displayName: 'Alice' },
    ]);

    const byDisplayName = await search(owner.headers, groupId, 'BOB');
    expect(byDisplayName.status).toBe(200);
    expect(byDisplayName.body.data).toMatchObject([
      { userId: bob.id, username: 'bobby', displayName: 'Bob' },
    ]);
  });

  it('caps results and excludes members who left', async () => {
    const [owner, alpha, beta, gamma] = [
      await fixture.verifiedUser('Alpha'),
      await fixture.verifiedUser('Beta'),
      await fixture.verifiedUser('Gamma'),
      await fixture.verifiedUser('Delta'),
    ];
    const groupId = await fixture.createGroup(owner.headers, 'Team', [
      alpha.id,
      beta.id,
      gamma.id,
    ]);

    await app.request.post(`/api/chats/${groupId}/leave`).set(gamma.headers);

    const capped = await search(owner.headers, groupId, 'a', 2);
    expect(capped.status).toBe(200);
    expect(capped.body.data).toHaveLength(2);
    expect(capped.body.data.map((member: { userId: string }) => member.userId)).not.toContain(
      gamma.id,
    );
  });

  it('searches channel subscribers', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const channelId = await fixture.createChannel(owner.headers, 'News');
    const joined = await app.request
      .post(`/api/chats/${channelId}/subscribe`)
      .set(reader.headers);
    expect(joined.status).toBe(201);

    const result = await search(owner.headers, channelId, 'read');
    expect(result.status).toBe(200);
    expect(result.body.data).toMatchObject([
      { userId: reader.id, displayName: 'Reader', role: 'subscriber' },
    ]);
  });

  it('rejects invalid query parameters', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const groupId = await fixture.createGroup(owner.headers, 'Team');

    const empty = await search(owner.headers, groupId, '');
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');

    const oversized = await search(owner.headers, groupId, 'a', 101);
    expect(oversized.status).toBe(400);
    expect(oversized.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires authentication and a verified email', async () => {
    const [owner, pending] = [
      await fixture.verifiedUser('Owner'),
      await fixture.unverifiedUser('Pending'),
    ];
    const groupId = await fixture.createGroup(owner.headers, 'Team', [pending.id]);

    const anonymous = await app.request
      .get(`/api/chats/${groupId}/members/search`)
      .query({ q: 'Owner' });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe('UNAUTHORIZED');

    const unverified = await search(pending.headers, groupId, 'Owner');
    expect(unverified.status).toBe(403);
    expect(unverified.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('returns NOT_CHAT_MEMBER for a verified non-member', async () => {
    const [owner, outsider] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Outsider'),
    ];
    const groupId = await fixture.createGroup(owner.headers, 'Team');

    const result = await search(outsider.headers, groupId, 'Owner');
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe('NOT_CHAT_MEMBER');
  });

  it('leaves group message search unchanged', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const groupId = await fixture.createGroup(owner.headers, 'Team');
    const sent = await app.request
      .post(`/api/chats/${groupId}/messages`)
      .set(owner.headers)
      .send({ body: 'hello search' });
    expect(sent.status).toBe(201);

    const result = await app.request
      .get(`/api/chats/${groupId}/messages/search`)
      .set(owner.headers)
      .query({ q: 'hello' });
    expect(result.status).toBe(200);
    expect(result.body.data).toMatchObject([{ body: 'hello search' }]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
npx vitest run tests/integration/messages/group-member-search.test.ts
```

Expected: FAIL with `404 NOT_FOUND` because the route does not exist yet.

- [ ] **Step 3: Add the query schema**

In `src/modules/messages/web/dto/message.schemas.ts`, add after `searchMessagesQuerySchema`:

```ts
/** Keyset-free search over active group or channel member summaries. */
export const searchGroupMembersQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export type SearchGroupMembersQuerySchema = z.infer<typeof searchGroupMembersQuerySchema>;
```

- [ ] **Step 4: Add the OpenAPI contract**

In `src/modules/messages/web/dto/message.openapi.ts`, add `searchGroupMembersQuerySchema` to the existing import list from `message.schemas.js`, placing it before `searchMessagesQuerySchema`. Add this entry to `messageContracts` after `listGroupMembers`:

```ts
  searchGroupMembers: {
    operationId: 'chats.searchGroupMembers',
    tags: ['Chats'],
    summary: 'Search active group or channel members',
    description:
      'Case-insensitive substring search over active member usernames and display names. Requires an active membership.',
    security: bearerSecurity,
    request: {
      params: chatParamsSchema,
      query: searchGroupMembersQuerySchema,
    },
    responses: {
      200: { description: 'The matching active members', schema: groupMemberListResponse },
      ...commonErrorResponses,
    },
  },
```

- [ ] **Step 5: Add the controller handler**

In `src/modules/messages/web/group.controller.ts`, add `searchGroupMembersQuerySchema` to the import list from `message.schemas.js`. Add this handler after `listMembers`:

```ts
  searchMembers: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const { q, limit } = searchGroupMembersQuerySchema.parse(req.query);
    const members = await this.groups.searchMembers(this.requireUser(req).id, chatId, q, limit);
    this.response.list(
      res,
      members.map((member) => this.present(member)),
    );
  };
```

- [ ] **Step 6: Register the route**

In `src/modules/messages/web/routes/messages.router.ts`, insert this route immediately after the `GET /:chatId/members` route and before `DELETE /:chatId/members/:userId`:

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

- [ ] **Step 7: Run the integration test to verify it passes**

Run:

```bash
npx vitest run tests/integration/messages/group-member-search.test.ts
```

Expected: PASS.

- [ ] **Step 8: Check the OpenAPI document**

Run the application test app through the existing integration suite, or call `GET /api/openapi.json` during the live smoke in Task 3. Confirm `chats.searchGroupMembers` exists and that `q` and `limit` appear in its query parameters.

- [ ] **Step 9: Commit**

```bash
git add src/modules/messages/web/dto/message.schemas.ts \
  src/modules/messages/web/dto/message.openapi.ts \
  src/modules/messages/web/group.controller.ts \
  src/modules/messages/web/routes/messages.router.ts \
  tests/integration/messages/group-member-search.test.ts
git commit -m "feat(chats): expose member search endpoint"
```

---

### Task 3: Documentation, full verification, live smoke, and handoff

**Files:**
- Modify: `README.md`
- Modify: `plan.md` (gitignored; never commit)

**Interfaces:**
- Consumes: the `chats.searchGroupMembers` route from Task 2 and the unchanged `chats.searchMessages` route.
- Produces: final Phase 3.6 documentation, verification evidence, smoke evidence, and handoff.

- [ ] **Step 1: Update README**

Add a row to the messaging route table for:

```text
GET /api/chats/:chatId/members/search  Search active group/channel members by username or display name (owner/member only)
```

Add a short note near the message-search route stating that `GET /api/chats/:chatId/messages/search` already covers groups and channels, so Phase 3.6 adds only member search. Document that `q` is a case-insensitive substring of `username` or `displayName`, `limit` defaults to 30 and caps at 100, and the filter is in-memory over active members.

- [ ] **Step 2: Verify no config change is needed**

Run:

```bash
git diff --name-only HEAD~3 -- .env.example src/core/config
```

Expected: no output. If a config change exists, revert it before continuing.

- [ ] **Step 3: Run the full verification gates**

Run:

```bash
npm run typecheck
npm run build
npm run db:check
npm test
```

Expected: all exit 0; `npm run db:check` prints `Everything's fine 🐶🔥`; `npm test` reports all files and tests passing, including `tests/integration/messages/group-member-search.test.ts`.

- [ ] **Step 4: Record the lint baseline**

Run:

```bash
npm run lint
```

Expected: exit 1 with only the pre-existing `tests/unit/is-prime.test.ts` errors and `self-destruct-timer.ts` warning. If any changed path is reported, fix it and rerun.

- [ ] **Step 5: Live HTTP smoke**

Start PostgreSQL, Redis, and MinIO if they are not already running:

```bash
docker compose up -d postgres redis minio storage-init
```

Wait for PostgreSQL to be healthy. Start the compiled API with a fixed signing key shared by the temporary-user seeder:

```bash
ACCESS_TOKEN_PRIVATE_KEY=8G2VdOhjv9Z4WWuuYpmDUYHTQlKfTJkktq3QnxQbXmk \
DOCS_ENABLED=true \
MEDIA_BUCKET=messenger-media \
MEDIA_ACCESS_KEY_ID=minioadmin \
MEDIA_SECRET_ACCESS_KEY=minioadmin \
node dist/src/index.js > /tmp/opencode/phase36-api.log 2>&1
```

Note: `npm start` currently points at nonexistent `dist/index.js`; run `dist/src/index.js` directly.

Seed two verified temporary users and mint tokens using the same `ACCESS_TOKEN_PRIVATE_KEY`. Then verify:

```text
GET  /health/live                                      -> 200
GET  /health/ready                                     -> 200
GET  /api/openapi.json                                 -> 200 and contains chats.searchGroupMembers
GET  /api/chats/:groupId/members/search?q=<owner>       -> 200 with the owner in data
GET  /api/chats/:groupId/members/search?q=             -> 400 VALIDATION_ERROR
GET  /api/chats/:groupId/members/search with non-member -> 403 NOT_CHAT_MEMBER
GET  /api/chats/:groupId/messages/search?q=hello        -> 200
```

Stop the API process, delete the temporary users through SQL, and stop the Docker services started above.

- [ ] **Step 6: Update `plan.md` handoff**

Update `plan.md` (gitignored) with:

- Phase 3.6 commits and the spec/plan commits.
- Verification evidence, including the lint baseline.
- Live smoke results and cleanup confirmation.
- Remaining risks: in-memory filter over uncapped channel subscribers and no pagination cursor.
- Roadmap row 3.6 marked done.
- A stopping point that does not start Phase 3.7 or push.

- [ ] **Step 7: Commit documentation**

```bash
git add README.md
git commit -m "docs: document group and channel member search"
```

`plan.md` must not be staged or committed.

- [ ] **Step 8: Final state check**

Run:

```bash
git status --short
git log --oneline -6
pgrep -af '[n]ode dist/src/index.js' || true
docker compose ps --format '{{.Service}} {{.Status}}'
```

Expected: clean tracked tree; Phase 3.6 commits on top of `a71faa0`; no API process; no running `postgres`, `redis`, `minio`, or `storage-init` containers.

---

## Self-review checklist

- **Spec coverage:** §2 goals → Tasks 1–2; §3 decisions → Tasks 1–3; §4 non-goals → Global Constraints and Task 2; §5 architecture → Task 2; §6 components → Tasks 1–2; §7 behavior → Task 1; §8 errors → Tasks 1–2; §9 testing → Tasks 1–3; §10 docs → Task 3; §11 risks → Task 3 handoff; §12 acceptance → Task 3.
- **Placeholder scan:** no TBD/TODO/fill-in steps; every code step contains the full snippet or exact file/command.
- **Type consistency:** `searchMembers(viewerId, chatId, query, limit)` is used identically in Tasks 1–2; `SearchGroupMembersQuerySchema` is exported from the schema file in Task 2; `chats.searchGroupMembers` is the only new operation id; `GroupMemberListResponse` is reused with no new schema id.
- **Review Focus coverage:** all five listed failure modes have explicit tests in Tasks 1–2.
