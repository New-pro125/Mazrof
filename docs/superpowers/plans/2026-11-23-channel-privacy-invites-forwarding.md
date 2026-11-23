# Channel privacy, invite links, and forwarding attribution — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `chats.visibility` meaningful for channels, generalize the existing group invite lifecycle so channel owners can issue one reusable subscriber invite, and store a stable source-channel title snapshot on forwarded copies.

**Architecture:** Extend the existing `messages` module only. `MessagingPolicy` gains a channel-join check and becomes the owner check for visibility/invite management. The invite service and repository are renamed to `ChatInvite*` TypeScript symbols while continuing to use the physical `group_invites` table; `ChatMemberRepository.addInvitee` gains a target role and optional cap. One Drizzle migration adds `messages.forwarded_from_title`; `MessageService.forward` snapshots the source channel title and `MessagePresenter` exposes `forwardedFromTitle`. All existing routes, operation ids, and public error codes are preserved.

**Tech Stack:** Node 24, TypeScript 7.0.2, ESM, Express 5, Inversify 8 child containers, PostgreSQL 18 + Drizzle ORM, Zod 4, Vitest + Supertest, Biome, pino/prom-client.

**Spec:** `docs/superpowers/specs/2026-11-23-channel-privacy-invites-forwarding-design.md`

---

## File Structure

**New files**

- `drizzle/0027_<generated>.sql` — one migration adding the attribution column and two checks (exact generated name from `npm run db:generate`).
- `src/modules/messages/logic/entities/chat-invite-record.ts` — renamed from `group-invite-record.ts`.
- `src/modules/messages/logic/chat-invite-token.factory.ts` — renamed from `group-invite-token.factory.ts`.
- `src/modules/messages/logic/chat-invite.service.ts` — renamed from `group-invite.service.ts`.
- `src/modules/messages/logic/ports/chat-invite.repository.ts` — renamed from `group-invite.repository.ts`.
- `src/modules/messages/data/chat-invite.mapper.ts` — renamed from `group-invite.mapper.ts`.
- `src/modules/messages/data/postgres-chat-invite.repository.ts` — renamed from `postgres-group-invite.repository.ts`.
- `src/modules/messages/web/chat-invite.controller.ts` — four invite handlers moved out of `GroupController`.
- `tests/integration/messages/channel-privacy.test.ts` — private/public subscribe and visibility behavior.
- `tests/integration/messages/channel-invites.test.ts` — full channel invite lifecycle.
- `tests/integration/messages/channel-forwarding.test.ts` — channel attribution end to end.
- `tests/unit/chat-invite.service.test.ts` — renamed from `group-invite.service.test.ts`.
- `tests/unit/chat-invite-token.factory.test.ts` — renamed from `group-invite-token.factory.test.ts`.
- `tests/integration/messages/chat-invite-repository.test.ts` — renamed from `group-invite-repository.test.ts`.

**Modified files**

- `src/core/database/schema/messaging.schema.ts` — `forwarded_from_title` column and checks; invite/chat comments.
- `src/modules/messages/data/message.mapper.ts`, `data/postgres-message.repository.ts` — column selection/mapping/insert.
- `src/modules/messages/logic/entities/message-record.ts`, `logic/ports/message.repository.ts` — `forwardedFromTitle`.
- `src/modules/messages/logic/message.service.ts` — source-channel title snapshot in `forward`.
- `src/modules/messages/web/message-presenter.service.ts`, `web/dto/message.openapi.ts` — public field and descriptions.
- `src/modules/messages/logic/messaging-policy.service.ts`, `logic/channel.service.ts`, `logic/group.service.ts` — join/owner checks.
- `src/modules/messages/logic/ports/chat-member.repository.ts`, `data/postgres-chat-member.repository.ts` — role/cap admission.
- `src/modules/messages/messages.types.ts`, `messages.container.ts`, `web/group.controller.ts`, `web/routes/messages.router.ts` — DI and routing.
- `tests/unit/messaging-policy.test.ts`, `tests/unit/channel.service.test.ts`, `tests/unit/group.service.test.ts`, `tests/unit/group-invite-schemas.test.ts` (imports only if needed), `tests/integration/messages/messaging-repositories.test.ts`, `tests/integration/messages/message-api.test.ts`.
- `README.md`, `plan.md` (handoff only; `plan.md` stays untracked and must never be committed).

**Unchanged by design**

- Physical table/column names `group_invites`, `group_invites.chat_id`, index/constraint names, and `GROUP_INVITE_NOT_FOUND` / `GROUP_INVITE_INVALID` public codes.
- Route paths, operation ids, status codes, and the shared `rl:messages:` rate limiter wiring.
- `.env.example` — no new configuration.

---

## Prerequisites (once, before Task 1)

- [ ] Confirm `git status` is clean on local `main` at the spec commit `f5d9b1d`; nothing has been pushed.
- [ ] Install dependencies and start the local dependencies if they are not already running:

  ```bash
  npm ci
  docker compose up -d postgres redis minio storage-init
  npm run db:migrate
  ```

- [ ] Confirm the baseline is usable: `npx vitest run tests/integration/messages/channel-lifecycle.test.ts tests/integration/messages/group-invites.test.ts` passes.
- [ ] Remember the known lint baseline: `tests/unit/is-prime.test.ts` errors and the `self-destruct-timer.ts` warning are pre-existing; report them at the end, do not fix them in this phase.

---

## Task 1: Persist and expose forward-attribution snapshots

**Files:** `messaging.schema.ts`, new `drizzle/0027_*.sql`, `message-record.ts`, `message.mapper.ts`, `message.repository.ts`, `postgres-message.repository.ts`, `message.service.ts`, `message-presenter.service.ts`, `message.openapi.ts`, `tests/integration/messages/channel-forwarding.test.ts`.

- [ ] Write the failing integration test first in `tests/integration/messages/channel-forwarding.test.ts`:

  ```ts
  import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
  import { TestApp } from '../../helpers/test-app.js';
  import { MessagingApiFixture } from './messaging-api.fixture.js';

  describe('Channel forward attribution', () => {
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

    it('snapshots the source channel title when forwarding to a group', async () => {
      const [owner, reader] = [
        await fixture.verifiedUser('ChannelOwner'),
        await fixture.verifiedUser('GroupOwner'),
      ];
      const channelId = await fixture.createChannel(owner.headers, 'Daily Brief', 'News');
      const groupId = await fixture.createGroup(reader.headers, 'Reading Club', [owner.id]);

      const posted = await app.request
        .post(`/api/chats/${channelId}/messages`)
        .set(owner.headers)
        .send({ body: 'Headlines' });
      expect(posted.status).toBe(201);

      const forwarded = await app.request
        .post(`/api/chats/${channelId}/messages/${posted.body.data.id}/forward`)
        .set(owner.headers)
        .send({ targetChatId: groupId });
      expect(forwarded.status).toBe(201);
      expect(forwarded.body.data).toMatchObject({
        body: 'Headlines',
        forwardedFromChatId: channelId,
        forwardedFromMessageId: posted.body.data.id,
        forwardedFromTitle: 'Daily Brief',
      });
    });

    it('leaves attribution null for forwards from non-channel chats', async () => {
      const [alice, bob] = [
        await fixture.verifiedUser('Alice'),
        await fixture.verifiedUser('Bob'),
      ];
      const source = await fixture.openDirectChat(bob.id, alice.headers);
      const target = await fixture.createGroup(alice.headers, 'Scratchpad');
      const sent = await app.request
        .post(`/api/chats/${source}/messages`)
        .set(alice.headers)
        .send({ body: 'plain forward' });

      const forwarded = await app.request
        .post(`/api/chats/${source}/messages/${sent.body.data.id}/forward`)
        .set(alice.headers)
        .send({ targetChatId: target });
      expect(forwarded.status).toBe(201);
      expect(forwarded.body.data.forwardedFromTitle).toBeNull();
    });
  });
  ```

- [ ] Run `npx vitest run tests/integration/messages/channel-forwarding.test.ts`; both cases fail because `forwardedFromTitle` is absent. This is the red state.
- [ ] In `src/core/database/schema/messaging.schema.ts`, add after `forwardedFromMessageId`:

  ```ts
  forwardedFromTitle: text('forwarded_from_title'),
  ```

- [ ] In the `messages` table's check list, add two checks using `sql.identifier` (the table is hash partitioned, so qualified identifiers are invalid on child partitions — follow the existing `messages_type_check` pattern):

  ```ts
  check(
    'messages_forwarded_title_check',
    sql`${sql.identifier('forwarded_from_title')} is null or char_length(${sql.identifier('forwarded_from_title')}) between 1 and 128`,
  ),
  check(
    'messages_forwarded_title_source_check',
    sql`${sql.identifier('forwarded_from_title')} is null or ${sql.identifier('forwarded_from_chat_id')} is not null`,
  ),
  ```

- [ ] Generate and review the migration:

  ```bash
  npm run db:generate
  cat drizzle/0027_*.sql
  npm run db:migrate
  ```

  Expected SQL: `ALTER TABLE "messages" ADD COLUMN "forwarded_from_title" text;`, `ALTER TABLE "messages" ADD CONSTRAINT "messages_forwarded_title_check" ...`, and `ALTER TABLE "messages" ADD CONSTRAINT "messages_forwarded_title_source_check" ...`. Never edit an applied migration; if the generated SQL differs materially, regenerate rather than hand-editing.

- [ ] In `src/modules/messages/logic/entities/message-record.ts`, append an optional last constructor field so existing construction sites keep working:

  ```ts
  readonly expiresAt: Date | null = null,
  readonly forwardedFromTitle: string | null = null,
  ```

- [ ] In `src/modules/messages/data/message.mapper.ts`, add `forwardedFromTitle: messages.forwardedFromTitle` to `messageSelection` and pass `row.forwardedFromTitle` as the final `new MessageRecord(...)` argument after `row.expiresAt`.
- [ ] In `src/modules/messages/logic/ports/message.repository.ts`, add `forwardedFromTitle?: string | null;` to `CreateMessageInput` beside the other forward fields.
- [ ] In `src/modules/messages/data/postgres-message.repository.ts`, add `forwardedFromTitle: input.forwardedFromTitle ?? null` to the `.values({...})` call in `create` only (do not add it to `createSecret`).
- [ ] In `src/modules/messages/logic/message.service.ts`, add the snapshot inside `forward` immediately before/after the existing `forwardedFromChatId` / `forwardedFromMessageId` fields; `this.chats` is already injected:

  ```ts
  const source = await this.chats.findById(sourceChatId);

  // ...inside messages.create(...)
  forwardedFromChatId: sourceChatId,
  forwardedFromMessageId: messageId,
  forwardedFromTitle: source?.type === 'channel' ? source.title : null,
  ```

  Keep all existing source/target membership and `assertCanPost(..., null)` checks unchanged. A missed lookup is defensive only and yields `null`.

- [ ] In `src/modules/messages/web/message-presenter.service.ts`, add `forwardedFromTitle: message.forwardedFromTitle` to `base` next to `forwardedFromMessageId`.
- [ ] In `src/modules/messages/web/dto/message.openapi.ts`, add `forwardedFromTitle: z.string().nullable(),` to `messageSchema` next to `forwardedFromMessageId`; keep `.meta({ id: 'Message' })`.
- [ ] Run `npx vitest run tests/integration/messages/channel-forwarding.test.ts tests/integration/messages/message-api.test.ts tests/integration/messages/messaging-repositories.test.ts`; all pass.
- [ ] Run `npm run typecheck` and `npm run db:check`; both pass.
- [ ] Commit: `feat(messages): snapshot channel title on forwarded copies`.

---

## Task 2: Enforce private channel visibility on subscription and management

**Files:** `messaging-policy.service.ts`, `channel.service.ts`, `group.service.ts`, `message.openapi.ts`, `messages.router.ts`, unit and integration tests.

- [ ] Write failing unit tests in `tests/unit/messaging-policy.test.ts`:

  - `assertChannelJoinable` returns for `public` without calling `members.find`.
  - For `private` with an active membership (`leftAt: null`) it resolves.
  - For `private` with a missing or soft-left membership it throws `NotFoundException` with message `Channel not found`.

  Use the existing `chat('channel')` helper with `visibility: 'private'` and the mocked `members.find`.

- [ ] Write failing unit tests in `tests/unit/channel.service.test.ts`:

  - Public channel: `subscribe` still calls `addOrReactivateSubscriber` and returns `{ view, created }`.
  - Private channel non-member: rejects with `NotFoundException`; `members.addOrReactivateSubscriber` is not called.
  - Private active subscriber: no-op success, `created: false`.
  - Private soft-left subscriber: same `404` as a non-member.
  - Assert call order: `requireChannel` → `assertChannelJoinable` → `assertChannelUnblocked`.

- [ ] Update `tests/unit/group.service.test.ts` `visibility` cases to expect `policy.requireManagedOwner` instead of `requireGroupOwner`.
- [ ] Write failing integration tests in `tests/integration/messages/channel-privacy.test.ts`:

  - Owner creates channel, verifies `visibility === 'public'`, toggles to `private`, and a non-member `POST /api/chats/:chatId/subscribe` returns `404` with code `NOT_FOUND`.
  - An active subscriber before the toggle keeps `GET /api/chats` access and gets a `200` idempotent subscribe after the toggle.
  - Channel admin promoted through the existing role route keeps access after the toggle.
  - Toggling back to `public` lets the non-member subscribe with `201`.
  - Non-owner `PATCH /api/chats/:chatId/visibility` returns `403 FORBIDDEN`; owner succeeds and the `ChatView` shows the new value.
  - Blocked active subscriber still gets `403 USER_BLOCKED`, confirming the join check did not remove the block check.

- [ ] Run the four edited/new test files and confirm the expected failures.
- [ ] In `src/modules/messages/logic/messaging-policy.service.ts`, add:

  ```ts
  async assertChannelJoinable(chat: ChatRecord, userId: string): Promise<void> {
    if (chat.visibility !== 'private') {
      return;
    }

    const membership = await this.members.find(chat.id, userId);

    if (!membership || membership.leftAt !== null) {
      throw new NotFoundException('Channel not found');
    }
  }
  ```

  Do not add a dedicated public error code; `404 NOT_FOUND` avoids disclosing the channel.

- [ ] In `src/modules/messages/logic/channel.service.ts`, change `subscribe` to:

  ```ts
  const chat = await this.policy.requireChannel(chatId);
  await this.policy.assertChannelJoinable(chat, userId);
  await this.policy.assertChannelUnblocked(chat, userId);
  const added = await this.members.addOrReactivateSubscriber(chatId, userId.toLowerCase());
  ```

  Update the class comment from “open subscription” to “creation and subscription”.

- [ ] In `src/modules/messages/logic/group.service.ts`, replace `requireGroupOwner(chatId, ownerId)` with `requireManagedOwner(chatId, ownerId)` in `setVisibility` only; the method name and return type stay the same.
- [ ] In `src/modules/messages/web/dto/message.openapi.ts`:

  - `createChannel.description`: channels start `public`; the owner can switch visibility; private channels require an invite for non-members.
  - `subscribe.description`: add that private-channel non-members receive `404 NOT_FOUND` and must use an invite; retain `201`/`200` semantics.
  - `setVisibility.summary`: “Change group or channel visibility”; description: owner only, group visibility is metadata only and channel visibility controls open subscription.

- [ ] Leave `src/modules/messages/web/routes/messages.router.ts` unchanged in this task: route descriptions are defined only by `messageContracts`, and route order/middleware must not move.
- [ ] Run `npx vitest run tests/unit/messaging-policy.test.ts tests/unit/channel.service.test.ts tests/unit/group.service.test.ts tests/integration/messages/channel-privacy.test.ts tests/integration/messages/channel-lifecycle.test.ts tests/integration/messages/channel-routes.test.ts`; all pass.
- [ ] Run `npm run typecheck`.
- [ ] Commit: `feat(channels): enforce private visibility on direct subscription`.

---

## Task 3: Generalize invites for groups and channels

**Files:** renamed invite modules, `chat-member.repository` port/implementation, `MESSAGES_TYPES`, `messages.container.ts`, `group.controller.ts`, new `chat-invite.controller.ts`, `messages.router.ts`, invite tests, OpenAPI descriptions.

- [ ] Rename TypeScript invite modules with `git mv`, preserving the physical table:

  ```bash
  git mv src/modules/messages/logic/entities/group-invite-record.ts src/modules/messages/logic/entities/chat-invite-record.ts
  git mv src/modules/messages/logic/group-invite-token.factory.ts src/modules/messages/logic/chat-invite-token.factory.ts
  git mv src/modules/messages/logic/group-invite.service.ts src/modules/messages/logic/chat-invite.service.ts
  git mv src/modules/messages/logic/ports/group-invite.repository.ts src/modules/messages/logic/ports/chat-invite.repository.ts
  git mv src/modules/messages/data/group-invite.mapper.ts src/modules/messages/data/chat-invite.mapper.ts
  git mv src/modules/messages/data/postgres-group-invite.repository.ts src/modules/messages/data/postgres-chat-invite.repository.ts
  git mv tests/unit/group-invite.service.test.ts tests/unit/chat-invite.service.test.ts
  git mv tests/unit/group-invite-token.factory.test.ts tests/unit/chat-invite-token.factory.test.ts
  git mv tests/integration/messages/group-invite-repository.test.ts tests/integration/messages/chat-invite-repository.test.ts
  ```

- [ ] In the renamed files, rename symbols and imports: `GroupInviteRecord`→`ChatInviteRecord`, `GeneratedGroupInviteToken`→`GeneratedChatInviteToken`, `GroupInviteTokenFactory`→`ChatInviteTokenFactory`, `GroupInviteService`→`ChatInviteService`, `GroupInviteView`→`ChatInviteView`, `GroupInviteIssueResult`→`ChatInviteIssueResult`, `GroupInviteRepository`→`ChatInviteRepository`, `GroupInviteUpsertInput`→`ChatInviteUpsertInput`, `PostgresGroupInviteRepository`→`PostgresChatInviteRepository`, `GroupInviteMapper`→`ChatInviteMapper`, `groupInviteSelection`→`chatInviteSelection`, `GroupInviteRow`→`ChatInviteRow`. Keep comments about hash-only storage; update “group” to “group or channel” where the code now serves both. Do **not** rename `groupInvites` (the Drizzle table export), `group_invites` (physical table), or index/constraint names.
- [ ] In `src/core/database/schema/messaging.schema.ts`, update only the `group_invites` comment to state there is one active invite per group or channel.
- [ ] Write failing unit tests in `tests/unit/chat-invite.service.test.ts`:

  - `get`, `issue`, and `revoke` call `policy.requireManagedOwner` and work for both a `group` and a `channel` chat record.
  - `issue` keeps `{ invite, token, url, rotated }`, uses `APP_ORIGIN`, and returns `rotated: true` on a second issue.
  - `redeem` with a group chat calls `members.addInvitee(chatId, [userId], 'member', config.groups.maxMembers)`.
  - `redeem` with a channel chat calls `members.addInvitee(chatId, [userId], 'subscriber', null)`.
  - Active membership returns the view without calling `addInvitee`; soft-left membership is readmitted.
  - Unknown token, non-managed chat, missing owner, blocked redeemer, and `result.full` still throw `GroupInviteInvalidException`, `UserBlockedException`, and `GroupFullException` as appropriate.

  Keep the existing `GROUP_INVITE_*` error expectations in this test; only the class/import names change.

- [ ] Write failing repository test updates in `tests/integration/messages/chat-invite-repository.test.ts` (rename only; behavior unchanged) and in `tests/integration/messages/messaging-repositories.test.ts` where `addInvitee(chat.id, [formerAdmin.id], 3)` becomes `addInvitee(chat.id, [formerAdmin.id], 'member', 3)`.
- [ ] Write failing HTTP tests in `tests/integration/messages/channel-invites.test.ts`, mirroring `group-invites.test.ts`:

  - Full channel invite lifecycle: `GET` before issue `404 GROUP_INVITE_NOT_FOUND`; `POST` `201` with raw token/URL; `GET` metadata contains only hint/timestamps and no raw token; raw `group_invites` row stores `sha256(token)`; rotate `200` with invalidated old token; revoke `204` with invalidated new token; repeat revoke `204`.
  - Redemption adds an active `subscriber`: `GET /api/chats/:chatId/members` shows the redeemer with `role: 'subscriber'`; active redemption is a no-op; after soft leave the row is reactivated as `subscriber`.
  - Non-owner `GET|POST|DELETE /:chatId/invite` returns `403 FORBIDDEN`; anonymous calls return `401`.
  - Blocked redeemer returns `403 USER_BLOCKED`.
  - Channel invites ignore `GROUP_MAX_MEMBERS`: temporarily set `config.groups.maxMembers = 1` and confirm a second redeemer still joins.
  - The old group invite integration test file continues to pass unchanged.

- [ ] Change `src/modules/messages/logic/ports/chat-member.repository.ts` `addInvitee` to:

  ```ts
  addInvitee(
    chatId: string,
    userIds: readonly string[],
    role: 'member' | 'subscriber',
    maxMembers: number | null,
  ): Promise<{ added: ChatMemberRecord[]; full: boolean }>;
  ```

  Update its doc comment to say a reactivated row is forced to the requested role and `maxMembers: null` means uncapped.

- [ ] In `src/modules/messages/data/postgres-chat-member.repository.ts`, update `addInvitee(chatId, userIds, role, maxMembers)`:

  - Replace the cap condition with:

    ```ts
    if (maxMembers !== null && activeIds.size + newcomers.length > maxMembers) {
      return { added: [], full: true };
    }
    ```

  - Replace both hardcoded `'member'` role values in `.values(...)` and `.onConflictDoUpdate({ set: ... })` with the `role` argument.
  - Keep the chat-row `FOR UPDATE` lock, transaction, unique id normalization, and `PersistenceException` wrapping.

- [ ] In `src/modules/messages/logic/chat-invite.service.ts`:

  - Replace `requireGroupOwner` with `requireManagedOwner` in `get`, `issue`, and `revoke`.
  - Keep the token factory, `APP_ORIGIN` URL construction, `upsert`, and `toView` unchanged.
  - Replace `redeem` with:

    ```ts
    async redeem(userId: string, token: string): Promise<ChatView> {
      const invite = await this.invites.findByTokenHash(this.tokens.hash(token));

      if (!invite) {
        throw new GroupInviteInvalidException();
      }

      const chat = await this.chats.findById(invite.chatId);

      if (chat?.type !== 'group' && chat?.type !== 'channel') {
        throw new GroupInviteInvalidException();
      }

      const owner = (await this.members.listByChat(chat.id)).find(
        (member) => member.role === 'owner',
      );

      if (!owner) {
        throw new GroupInviteInvalidException();
      }

      await this.policy.assertPairUnblocked(owner.userId, userId);

      const existing = await this.members.find(chat.id, userId);

      if (existing && existing.leftAt === null) {
        return this.chatService.view(chat, userId);
      }

      const result = await this.members.addInvitee(
        chat.id,
        [userId],
        chat.type === 'channel' ? 'subscriber' : 'member',
        chat.type === 'channel' ? null : this.config.groups.maxMembers,
      );

      if (result.full) {
        throw new GroupFullException();
      }

      return this.chatService.view(chat, userId);
    }
    ```

- [ ] Create `src/modules/messages/web/chat-invite.controller.ts` as a request-scoped `@injectable()` controller with the four handlers moved verbatim from `GroupController` (`getInvite`, `issueInvite`, `revokeInvite`, `joinByInvite`), injecting `MESSAGES_TYPES.ChatInviteService`, `MESSAGES_TYPES.ChatViewPresenter`, and `CORE_TYPES.ApiResponse`. Move `presentInvite`, `presentIssue`, and `requireUser` into it unchanged. Keep `ApiResponse` status codes: `ok`, `send(200|201)`, `noContent`.
- [ ] In `src/modules/messages/web/group.controller.ts`, remove the four invite handlers, the `ChatInviteService` injection, `GroupInvite*` imports, `inviteTokenParamsSchema`, and the two presentation helpers. Keep group creation/members/roles/visibility/leave/delete unchanged.
- [ ] In `src/modules/messages/messages.types.ts`, rename `GroupInviteRepository`, `GroupInviteService`, `GroupInviteTokenFactory` to `ChatInviteRepository`, `ChatInviteService`, `ChatInviteTokenFactory` (keep `Symbol.for(...)` string values unchanged so no other container is affected) and add `ChatInviteController: Symbol.for('Messages.ChatInviteController')`.
- [ ] In `src/modules/messages/messages.container.ts`, update imports/bindings for the renamed symbols and classes; bind `ChatInviteController` as a request-scoped controller beside `GroupController`.
- [ ] In `src/modules/messages/web/routes/messages.router.ts`, add the `ChatInviteController` type import and switch the four invite route handlers (including `POST /invite/:token/join`) to resolve `MESSAGES_TYPES.ChatInviteController`. Keep them in their current positions before `/:chatId/...` routes and keep middleware order and operation ids unchanged.
- [ ] In `src/modules/messages/web/dto/message.openapi.ts`, update descriptions for `setVisibility`, `getInvite`, `issueInvite`, `revokeInvite`, and `joinByInvite` to say group or channel, note channels join as `subscriber`, and note group caps/channel uncapped. Keep `GroupInvite` / `GroupInviteIssue` schema ids, operation ids, status codes, and security schemes unchanged.
- [ ] Run `npx vitest run tests/unit/chat-invite.service.test.ts tests/unit/chat-invite-token.factory.test.ts tests/unit/group.service.test.ts tests/integration/messages/chat-invite-repository.test.ts tests/integration/messages/group-invites.test.ts tests/integration/messages/channel-invites.test.ts tests/integration/messages/messaging-repositories.test.ts`; all pass.
- [ ] Run `npm run typecheck` and grep for stale symbols: `grep -R "GroupInviteService\\|GroupInviteRepository\\|GroupInviteTokenFactory\\|addInvitee([^,]*,[^,]*,[^,)]*)" src tests` should return no application code.
- [ ] Commit: `refactor(chats): generalize invite lifecycle for channels`.

---

## Task 4: Documentation, full verification, live smoke, and handoff

**Files:** `README.md`, `plan.md` (untracked handoff only).

- [ ] Update `README.md`:

  - Messaging route table: describe `/api/chats/:chatId/visibility` as owner-only group **or channel** visibility.
  - Describe invite routes and `/api/chats/invite/:token/join` as group or channel links; groups join as `member`, channels as `subscriber`.
  - In the Channels subsection, state that channels start public, the owner may switch to private, private-channel non-members receive `404` and must use an invite, and channel invites are uncapped.
  - Document `forwardedFromTitle` on message responses as a stable snapshot of the source channel title (present only for forwards out of channels; otherwise `null`).
  - Note that `GROUP_INVITE_NOT_FOUND` and `GROUP_INVITE_INVALID` cover both group and channel invites.

- [ ] Verify no `.env.example` or configuration change is needed; if any was introduced, revert it.
- [ ] Run the full verification suite:

  ```bash
  npm run typecheck
  npm run lint
  npm run build
  npm run db:check
  npm test
  ```

- [ ] Record results. `npm run lint` is expected to remain red only on the pre-existing `tests/unit/is-prime.test.ts` errors and `self-destruct-timer.ts` warning; report that baseline explicitly and do not fix it here. All other commands must pass.
- [ ] Live HTTP smoke (start and stop everything you start):

  ```bash
  MEDIA_BUCKET=messenger-media MEDIA_ACCESS_KEY_ID=minioadmin MEDIA_SECRET_ACCESS_KEY=minioadmin npm run start
  ```

  - `GET /health/live` → `200`; `GET /health/ready` → `200`.
  - `GET /api/openapi.json` → `200` and contains `chats.setVisibility`, `chats.issueInvite`, `chats.joinByInvite`, `chats.subscribe`, `chats.forwardMessage`, and the `forwardedFromTitle` property on `Message`.
  - Unauthenticated `POST /api/chats/channel` → `401 UNAUTHORIZED`.
  - Success path with a temporary verified user: create channel → `PATCH .../visibility private` → issue invite → join with a second temporary verified user → post as owner → forward into a group where the owner is an active member → confirm `forwardedFromTitle`.
  - Error path: a third temporary verified user subscribes to the private channel → `404 NOT_FOUND`.
  - Stop the API process, delete the temporary users through the auth API or SQL, and stop any Docker services you started. If the smoke used a disposable local database, `npm run db:reset` may be used instead of per-user cleanup.

- [ ] Commit: `docs: document channel privacy invites and forwarding attribution`.
- [ ] Update `plan.md` (gitignored — never commit) with the Phase 3.5 handoff: commits, verification evidence (including the lint baseline), smoke results, and remaining risks.
- [ ] **Stop. Do not start implementation of the next roadmap phase and do not push without explicit instruction.**

---

## Review Focus (checked while writing this plan)

- **Spec coverage:** Task 1 covers spec §6.3, §7.5, §8.3; Task 2 covers §6.1, §7.1–7.2, §8.1; Task 3 covers §6.2, §6.4, §7.3–7.4, §8.2; Task 4 covers §11–12 and the Definition of Done in `AGENTS.md`.
- **No placeholders:** the migration filename is the only generated value; its expected SQL is specified. All renamed symbols and call sites are enumerated.
- **Type consistency:** `forwardedFromTitle: string | null` appears in schema, selection, mapper, record, repository input, service, presenter, and OpenAPI. `addInvitee` has one signature and explicitly typed callers. `ChatInvite*` names are complete; public schema ids and codes stay `GroupInvite*`.
- **Ordering:** attribution lands first because its integration test exercises already-existing channel posting/forwarding; visibility next because invite redemption depends on managed-chat ownership; invite generalization last; docs and verification after all behavior.
- **Non-regression:** group creation/members/roles/leave/delete handlers stay in `GroupController`; secret-message inserts and secret forwarding restrictions are untouched; literal `/invite/...` routes stay before `/:chatId/...` routes; no new error code, route, operation id, config value, or physical table rename.
