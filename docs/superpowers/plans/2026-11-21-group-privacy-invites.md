# Group privacy and invite links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add private-by-default group visibility and one owner-controlled, hash-only rotating invite link with immediate verified-user redemption.

**Architecture:** Extend the messages module with a `GroupInviteService`, a `GroupInviteRepository` backed by one new Postgres table, and a small visibility column on `chats`. `MessagingPolicy` becomes the single owner/group assertion used by both `GroupService` and `GroupInviteService`; all five routes stay under `/api/chats` and use the existing response envelope, Zod validation, and OpenAPI registry.

**Tech Stack:** Node 24, TypeScript 7.0.2, ESM, Express 5, Inversify 8, Drizzle ORM/PostgreSQL 18, Zod 4, Vitest + Supertest, Biome, pino, Pino HTTP, prom-client.

**Spec:** `docs/superpowers/specs/2026-11-21-group-privacy-invites-design.md`

## Global Constraints

- Groups only; channels, discovery/search, self-join by id, join approvals, and the profile-level “who can add users to groups” setting are out of scope.
- `public` visibility is metadata only in Phase 3.3: stored, exposed in `ChatView`, owner-mutable, no behavior change; global search stays Phase 7.1.
- New groups default to `private`; the owner may switch `private` ↔ `public` at any time.
- Exactly one active reusable invite link per group; no expiry, no use count, and no new config value.
- Owner-only issue/read/rotate/revoke/visibility management; admins gain no invite powers.
- Generate the raw token with `randomBytes(24).toString('base64url')`; store only its SHA-256 hex digest and a 4-character raw-token hint.
- Return the raw token/URL only from `POST .../invite`; `GET .../invite` returns metadata/hint only; losing the link requires rotation.
- Invite URL is `${APP_ORIGIN}/invite/{token}` using the existing `APP_ORIGIN`; do not change `.env.example` or add configuration.
- Redemption is immediate: verified user joins, active member is a no-op, soft-left member is reactivated as `member`, existing owner block check and `GROUP_MAX_MEMBERS` apply.
- New codes: `GROUP_INVITE_NOT_FOUND` → 404 and `GROUP_INVITE_INVALID` → 404; reuse `FORBIDDEN`, `USER_BLOCKED`, `GROUP_FULL`, and `VALIDATION_ERROR`.
- All JSON goes through `ApiResponse`; all routes go through `DocumentedRouter` with a `RouteContract`.
- Use `@/...` aliases and explicit `.js` extensions in relative ESM imports; single quotes, semicolons, trailing commas, 2-space indentation, 100-character lines.
- Put behavior in classes; prefer constructor injection with `@inject(TYPE_SYMBOL)`; keep Drizzle types inside the data layer.
- Generate one new migration after `0024`, review it as SQL, and never edit an applied migration.
- Do not commit `.env`, secrets, raw invite tokens, or temporary test users; stop any API process started for smoke testing.

## Review Focus

- **Rotated/revoked token replay:** any old link must return `404 GROUP_INVITE_INVALID` with no group detail; pinned in Task 8 unit tests and Task 10 integration tests.
- **Token leakage:** `GET .../invite` must never return the raw token/URL, and the invite table must contain no raw-token column; pinned in Task 6 repository tests and Task 10 integration tests.
- **Non-owner management:** a member or admin must receive `403 FORBIDDEN` for visibility and every invite-management route; pinned in Task 3 unit tests and Task 10 integration tests.
- **Soft-left former admin redemption:** invite redemption must produce role `member` while preserving read/mute fields; pinned in Task 7 repository tests and Task 8 unit tests.
- **Capacity and block checks:** redemption must still return `409 GROUP_FULL` and `403 USER_BLOCKED` before writing; pinned in Task 8 unit tests and Task 10 integration tests.

---

### Task 1: Error codes and domain exceptions

**Files:**
- Modify: `src/core/errors/error-code.ts`
- Modify: `src/core/errors/domain.error.ts`
- Modify: `src/core/errors/error-mapper.ts`
- Modify: `tests/unit/group-config-and-errors.test.ts`

**Interfaces:**
- Consumes: `ErrorCode` object, `DomainException`, `ErrorMapper.map(error: unknown): ErrorMapping`.
- Produces: `ErrorCode.GROUP_INVITE_NOT_FOUND`, `ErrorCode.GROUP_INVITE_INVALID`, `GroupInviteNotFoundException`, `GroupInviteInvalidException`, both mapped to HTTP 404.

- [ ] **Step 1: Write the failing test**

Add to `tests/unit/group-config-and-errors.test.ts`:

```ts
import {
  GroupFullException,
  GroupInviteInvalidException,
  GroupInviteNotFoundException,
  OwnerCannotLeaveException,
  OwnerRoleImmutableException,
} from '@/core/errors/domain.error.js';
```

Append this test inside `describe('group error mapping', ...)`:

```ts
  it('maps invite read and redeem failures to distinct 404 codes', () => {
    expect(mapper.map(new GroupInviteNotFoundException())).toMatchObject({
      status: 404,
      code: ErrorCode.GROUP_INVITE_NOT_FOUND,
    });
    expect(mapper.map(new GroupInviteInvalidException())).toMatchObject({
      status: 404,
      code: ErrorCode.GROUP_INVITE_INVALID,
    });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/group-config-and-errors.test.ts --silent`

Expected: FAIL because `GroupInviteInvalidException` and `GroupInviteNotFoundException` are not exported.

- [ ] **Step 3: Write minimal implementation**

In `src/core/errors/error-code.ts`, add after `OWNER_ROLE_IMMUTABLE`:

```ts
  GROUP_INVITE_NOT_FOUND: 'GROUP_INVITE_NOT_FOUND',
  GROUP_INVITE_INVALID: 'GROUP_INVITE_INVALID',
```

In `src/core/errors/domain.error.ts`, append after `OwnerRoleImmutableException`:

```ts
export class GroupInviteNotFoundException extends DomainException {
  readonly code = ErrorCode.GROUP_INVITE_NOT_FOUND;

  constructor(message = 'This group does not have an active invite', options?: AppErrorOptions) {
    super(message, options);
  }
}

export class GroupInviteInvalidException extends DomainException {
  readonly code = ErrorCode.GROUP_INVITE_INVALID;

  constructor(message = 'This group invite is invalid or no longer active', options?: AppErrorOptions) {
    super(message, options);
  }
}
```

In `src/core/errors/error-mapper.ts`, add after `[ErrorCode.OWNER_ROLE_IMMUTABLE]: 409,`:

```ts
  [ErrorCode.GROUP_INVITE_NOT_FOUND]: 404,
  [ErrorCode.GROUP_INVITE_INVALID]: 404,
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/group-config-and-errors.test.ts --silent`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/errors/error-code.ts src/core/errors/domain.error.ts src/core/errors/error-mapper.ts tests/unit/group-config-and-errors.test.ts
git commit -m "feat(errors): add group invite error codes"
```

### Task 2: Visibility column, migration, and chat-view exposure

**Files:**
- Modify: `src/core/database/schema/messaging.schema.ts`
- Modify: `src/modules/messages/logic/entities/chat-record.ts`
- Modify: `src/modules/messages/logic/entities/chat-view.ts`
- Modify: `src/modules/messages/data/chat.mapper.ts`
- Modify: `src/modules/messages/web/chat-view.presenter.ts`
- Modify: `src/modules/messages/web/dto/message.schemas.ts`
- Modify: `src/modules/messages/web/dto/message.openapi.ts`
- Modify: `tests/helpers/test-app.ts`
- Create: `tests/unit/chat-visibility.test.ts`
- Generate: `drizzle/0025_*.sql` and `drizzle/meta/0025_snapshot.json` with Drizzle Kit

**Interfaces:**
- Consumes: `chats` Drizzle table, `ChatRecord`, `ChatView`, `ChatViewPresenter.present(chat: ChatView)`.
- Produces: `GroupVisibility = 'private' | 'public'`, `ChatRecord.visibility`, `ChatView.visibility`, presenter `visibility` (non-null only for groups), `groupVisibilitySchema`, `chats.visibility` column, `group_invites` table.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/chat-visibility.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { UserSummary } from '@/core/users/user-summary.reader.js';
import { ChatRecord, type GroupVisibility } from '@/modules/messages/logic/entities/chat-record.js';
import { ChatView } from '@/modules/messages/logic/entities/chat-view.js';
import { ChatViewPresenter } from '@/modules/messages/web/chat-view.presenter.js';

const ID = '00000000-0000-7000-8000-000000000010';
const PARTICIPANT: UserSummary = {
  id: '00000000-0000-7000-8000-000000000001',
  username: 'owner',
  displayName: 'Owner',
  avatarKey: null,
};

function record(type: 'group' | 'direct', visibility: GroupVisibility): ChatRecord {
  return new ChatRecord(
    ID,
    type,
    type === 'group' ? 'Team' : null,
    type === 'direct' ? `direct:${PARTICIPANT.id}` : null,
    PARTICIPANT.id,
    new Date('2026-11-21T00:00:00.000Z'),
    new Date('2026-11-21T00:00:00.000Z'),
    visibility,
  );
}

describe('group visibility in chat views', () => {
  it('copies visibility from the chat record into the view and presenter', () => {
    const view = new ChatView(record('group', 'public'), [PARTICIPANT], 0);

    expect(view.visibility).toBe('public');
    expect(new ChatViewPresenter().present(view)).toMatchObject({
      id: ID,
      type: 'group',
      visibility: 'public',
    });
  });

  it('hides visibility on direct-chat JSON while keeping it on the domain view', () => {
    const view = new ChatView(record('direct', 'private'), [PARTICIPANT], 0);

    expect(view.visibility).toBe('private');
    expect(new ChatViewPresenter().present(view).visibility).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/chat-visibility.test.ts --silent`

Expected: FAIL because `GroupVisibility`, the eighth `ChatRecord` argument, `ChatView.visibility`, and presenter `visibility` do not exist.

- [ ] **Step 3: Add the Drizzle schema**

In `src/core/database/schema/messaging.schema.ts`, add `visibility` after `directKey` in `chats`:

```ts
    directKey: text('direct_key'),
    visibility: text('visibility').notNull().default('private'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
```

Add this check to the `chats` constraint list after `chats_type_check`:

```ts
    check('chats_visibility_check', sql`${table.visibility} in ('private', 'public')`),
```

Append this table after `chats`:

```ts
/**
 * One active, reusable invite per group.
 *
 * Only the SHA-256 hash and a display hint are stored. The raw token is shown
 * once when it is issued or rotated; revocation deletes the row.
 */
export const groupInvites = pgTable(
  'group_invites',
  {
    chatId: uuid('chat_id')
      .notNull()
      .references(() => chats.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    tokenHint: text('token_hint').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.chatId], name: 'group_invites_pkey' }),
    uniqueIndex('group_invites_token_hash_unique').on(table.tokenHash),
    check('group_invites_token_hash_check', sql`char_length(${table.tokenHash}) = 64`),
    check('group_invites_token_hint_check', sql`char_length(${table.tokenHint}) = 4`),
  ],
);
```

- [ ] **Step 4: Generate and review the migration**

Run: `npm run db:generate`

Inspect the generated `drizzle/0025_*.sql`. It must contain:

```sql
ALTER TABLE "chats" ADD COLUMN "visibility" text DEFAULT 'private' NOT NULL;
ALTER TABLE "chats" ADD CONSTRAINT "chats_visibility_check" CHECK ("visibility" in ('private', 'public'));
CREATE TABLE "group_invites" (
  "chat_id" uuid PRIMARY KEY NOT NULL,
  "token_hash" text NOT NULL,
  "token_hint" text NOT NULL,
  "created_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "group_invites_token_hash_check" CHECK (char_length("token_hash") = 64),
  CONSTRAINT "group_invites_token_hint_check" CHECK (char_length("token_hint") = 4),
  FOREIGN KEY ("chat_id") REFERENCES "chats"("id") ON DELETE cascade,
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null
);
CREATE UNIQUE INDEX "group_invites_token_hash_unique" ON "group_invites" ("token_hash");
```

If Drizzle emits a different clause ordering, keep it only if all names, types, defaults, checks, and FKs above are present. Do not edit an applied migration; this migration has not been applied yet.

- [ ] **Step 5: Implement domain and mapping changes**

In `src/modules/messages/logic/entities/chat-record.ts`, add before `ChatRecord`:

```ts
export type GroupVisibility = 'private' | 'public';
```

Add the eighth constructor parameter after `updatedAt`:

```ts
    readonly updatedAt: Date,
    readonly visibility: GroupVisibility = 'private',
```

In `src/modules/messages/logic/entities/chat-view.ts`, add after `readonly title`:

```ts
  readonly visibility: GroupVisibility;
```

Change the import to:

```ts
import type { ChatRecord, ChatType, GroupVisibility } from '@/modules/messages/logic/entities/chat-record.js';
```

Add inside the constructor after `this.title = chat.title;`:

```ts
    this.visibility = chat.visibility;
```

In `src/modules/messages/data/chat.mapper.ts`, add after `directKey: chats.directKey,`:

```ts
  visibility: chats.visibility,
```

Extend the `ChatMapper.toRecord` return call after `row.updatedAt,`:

```ts
      row.updatedAt,
      row.visibility,
```

In `src/modules/messages/web/chat-view.presenter.ts`, add after `title: chat.title,`:

```ts
      visibility: chat.type === 'group' ? chat.visibility : null,
```

In `src/modules/messages/web/dto/message.schemas.ts`, add after `canonicalUuidSchema`:

```ts
/** Group privacy flag. It is metadata only until global discovery ships. */
export const groupVisibilitySchema = z.enum(['private', 'public']);
```

In `src/modules/messages/web/dto/message.openapi.ts`, add after `type: z.enum(['direct', 'secret', 'group', 'channel']),`:

```ts
    visibility: z.enum(['private', 'public']).nullable(),
```

In `tests/helpers/test-app.ts`, add `group_invites,` on its own line after `chat_members,` in the `TRUNCATE TABLE` list.

- [ ] **Step 6: Run targeted tests and migration check**

Run: `npx vitest run tests/unit/chat-visibility.test.ts --silent`

Expected: PASS.

Run: `npm run db:check`

Expected: PASS with no schema drift.

- [ ] **Step 7: Commit**

```bash
git add src/core/database/schema/messaging.schema.ts src/modules/messages/logic/entities/chat-record.ts src/modules/messages/logic/entities/chat-view.ts src/modules/messages/data/chat.mapper.ts src/modules/messages/web/chat-view.presenter.ts src/modules/messages/web/dto/message.schemas.ts src/modules/messages/web/dto/message.openapi.ts tests/helpers/test-app.ts tests/unit/chat-visibility.test.ts drizzle
git commit -m "feat(groups): add group visibility and invite schema"
```

### Task 3: Shared group and owner assertions

**Files:**
- Modify: `src/modules/messages/logic/messaging-policy.service.ts`
- Create: `tests/unit/messaging-policy.test.ts`

**Interfaces:**
- Consumes: `ChatRepository.findById`, `ChatMemberRepository.find`, `UserBlockReader.isBlockedBetween`.
- Produces: `MessagingPolicy.requireGroup(chatId: string): Promise<ChatRecord>`, `MessagingPolicy.requireGroupOwner(chatId: string, userId: string): Promise<ChatRecord>`; existing `requireMember`, `assertChatUnblocked`, and `assertPairUnblocked` remain unchanged.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/messaging-policy.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, NotFoundException } from '@/core/errors/http.error.js';
import type { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import { ChatMemberRecord } from '@/modules/messages/logic/entities/chat-member-record.js';
import { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';

const CHAT_ID = '00000000-0000-7000-8000-000000000010';
const OWNER = '00000000-0000-7000-8000-000000000001';
const ADMIN = '00000000-0000-7000-8000-000000000002';
const MEMBER = '00000000-0000-7000-8000-000000000003';

function chat(type: 'group' | 'direct' = 'group'): ChatRecord {
  return new ChatRecord(
    CHAT_ID,
    type,
    type === 'group' ? 'Team' : null,
    null,
    OWNER,
    new Date(),
    new Date(),
  );
}

function membership(userId: string, role: 'owner' | 'admin' | 'member', leftAt: Date | null = null) {
  return new ChatMemberRecord(CHAT_ID, userId, role, new Date(), leftAt);
}

function setup() {
  const chats = { findById: vi.fn(async () => chat()) };
  const members = {
    find: vi.fn(async (_chatId: string, userId: string) => {
      if (userId === OWNER) {
        return membership(OWNER, 'owner');
      }
      if (userId === ADMIN) {
        return membership(ADMIN, 'admin');
      }
      return membership(MEMBER, 'member');
    }),
  };
  const blocks = { isBlockedBetween: vi.fn(async () => false) };
  const policy = new MessagingPolicy(
    members as unknown as ChatMemberRepository,
    blocks as never,
    chats as unknown as ChatRepository,
  );

  return { chats, members, blocks, policy };
}

describe('MessagingPolicy group ownership', () => {
  it('returns the chat only for an existing group', async () => {
    const { chats, policy } = setup();

    await expect(policy.requireGroup(CHAT_ID)).resolves.toMatchObject({ id: CHAT_ID });

    chats.findById.mockResolvedValueOnce(null);
    await expect(policy.requireGroup(CHAT_ID)).rejects.toBeInstanceOf(NotFoundException);

    chats.findById.mockResolvedValueOnce(chat('direct'));
    await expect(policy.requireGroup(CHAT_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('accepts only an active owner and rejects members, admins, and left owners', async () => {
    const { members, policy } = setup();

    await expect(policy.requireGroupOwner(CHAT_ID, OWNER)).resolves.toMatchObject({ id: CHAT_ID });
    await expect(policy.requireGroupOwner(CHAT_ID, ADMIN)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(policy.requireGroupOwner(CHAT_ID, MEMBER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    members.find.mockResolvedValueOnce(membership(OWNER, 'owner', new Date()));
    await expect(policy.requireGroupOwner(CHAT_ID, OWNER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/messaging-policy.test.ts --silent`

Expected: FAIL because the three-argument constructor, `requireGroup`, and `requireGroupOwner` do not exist.

- [ ] **Step 3: Write minimal implementation**

Replace `src/modules/messages/logic/messaging-policy.service.ts` with:

```ts
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import {
  NotChatMemberException,
  UserBlockedException,
} from '@/core/errors/domain.error.js';
import { ForbiddenException, NotFoundException } from '@/core/errors/http.error.js';
import type { UserBlockReader } from '@/core/privacy/user-block.reader.js';
import type { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

/**
 * Shared authorization rules for messaging.
 *
 * Membership, group, owner, and block checks live here so chat, group, and
 * invite flows cannot drift. A conversation is unavailable when either
 * participant has blocked the other.
 */
@injectable()
export class MessagingPolicy {
  constructor(
    @inject(MESSAGES_TYPES.ChatMemberRepository)
    private readonly members: ChatMemberRepository,
    @inject(CORE_TYPES.UserBlockReader) private readonly blocks: UserBlockReader,
    @inject(MESSAGES_TYPES.ChatRepository) private readonly chats: ChatRepository,
  ) {}

  async requireMember(chatId: string, userId: string): Promise<void> {
    const membership = await this.members.find(chatId, userId);

    if (!membership || membership.leftAt !== null) {
      throw new NotChatMemberException();
    }
  }

  async requireGroup(chatId: string): Promise<ChatRecord> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type !== 'group') {
      throw new NotFoundException('Group not found');
    }

    return chat;
  }

  async requireGroupOwner(chatId: string, userId: string): Promise<ChatRecord> {
    const chat = await this.requireGroup(chatId);
    const membership = await this.members.find(chatId, userId);

    if (!membership || membership.leftAt !== null || membership.role !== 'owner') {
      throw new ForbiddenException('Only the group owner may perform this action');
    }

    return chat;
  }

  async assertChatUnblocked(chatId: string, userId: string): Promise<void> {
    const memberships = await this.members.listByChat(chatId);

    for (const member of memberships) {
      if (member.userId !== userId) {
        await this.assertPairUnblocked(userId, member.userId);
      }
    }
  }

  async assertPairUnblocked(firstUserId: string, secondUserId: string): Promise<void> {
    if (await this.blocks.isBlockedBetween(firstUserId, secondUserId)) {
      throw new UserBlockedException();
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/messaging-policy.test.ts --silent`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/messages/logic/messaging-policy.service.ts tests/unit/messaging-policy.test.ts
git commit -m "refactor(messages): share group owner assertion"
```

### Task 4: Visibility persistence and `GroupService.setVisibility`

**Files:**
- Modify: `src/modules/messages/logic/ports/chat.repository.ts`
- Modify: `src/modules/messages/data/postgres-chat.repository.ts`
- Modify: `src/modules/messages/logic/group.service.ts`
- Modify: `tests/unit/group.service.test.ts`
- Create: `tests/integration/messages/group-visibility.test.ts`

**Interfaces:**
- Consumes: `MessagingPolicy.requireGroup`, `requireGroupOwner`, `ChatService.view(chat, viewerId)`, `ChatRepository.findById`.
- Produces: `ChatRepository.setVisibility(chatId: string, visibility: GroupVisibility): Promise<ChatRecord>`; `GroupService.setVisibility(ownerId: string, chatId: string, visibility: GroupVisibility): Promise<ChatView>`.

- [ ] **Step 1: Write the failing unit test**

In `tests/unit/group.service.test.ts`, change the `policy` mock inside `makeService` to:

```ts
  const policy = {
    requireMember: vi.fn(),
    requireGroup: vi.fn(async () => chat()),
    requireGroupOwner: vi.fn(async () => chat()),
    assertPairUnblocked: vi.fn(),
  };
```

Add `setVisibility: vi.fn(),` to the `chats` mock object.

Update existing tests that force non-group or non-owner behavior:

- In `it('maps a full addMany result to GROUP_FULL without writing elsewhere')`, add `policy.requireGroup.mockResolvedValue(chat());` and `policy.requireGroupOwner.mockResolvedValue(chat());`.
- In `it('rejects non-owners and non-group chats')`, replace `chats.findById.mockResolvedValue(chat())` with `policy.requireGroupOwner.mockResolvedValue(chat())`; replace `chats.findById.mockResolvedValue({ ...chat(), type: 'direct' })` with `policy.requireGroup.mockRejectedValue(new NotFoundException())`.
- In `it('refuses owner leave/removal and leaves other members softly')`, add `policy.requireGroup.mockResolvedValue(chat())` and `policy.requireGroupOwner.mockResolvedValue(chat())`.
- In `it('refuses owner removal through a case-variant UUID')`, add `policy.requireGroup.mockResolvedValue(chat())` and `policy.requireGroupOwner.mockResolvedValue(chat())`.
- In `it('promotes and demotes an active member idempotently')`, add `policy.requireGroup.mockResolvedValue(chat())` and `policy.requireGroupOwner.mockResolvedValue(chat())`.
- In `it('refuses role changes by non-owners and against the owner')`, replace `chats.findById.mockResolvedValue(chat())` with `policy.requireGroupOwner.mockResolvedValue(chat())`.
- In `it('maps missing, soft-left, and non-group role targets to 404')`, replace both `chats.findById.mockResolvedValue(...)` lines with `policy.requireGroup.mockResolvedValue(chat())` and `policy.requireGroup.mockRejectedValueOnce(new NotFoundException())` for the final non-group case.
- In `it('maps a null setRole result to 404')`, replace `chats.findById.mockResolvedValue(chat())` with `policy.requireGroup.mockResolvedValue(chat())` and `policy.requireGroupOwner.mockResolvedValue(chat())`.

Append these tests before the final `});`:

```ts
  it('changes visibility only after the owner check', async () => {
    const { service, chats, policy, chatService } = makeService();
    const publicChat = { ...chat(), visibility: 'public' as const };
    policy.requireGroupOwner.mockResolvedValue(publicChat);
    chats.setVisibility.mockResolvedValue(publicChat);
    chatService.view.mockResolvedValue({ id: publicChat.id, visibility: 'public' });

    const view = await service.setVisibility(OWNER, publicChat.id, 'public');

    expect(policy.requireGroupOwner).toHaveBeenCalledWith(publicChat.id, OWNER);
    expect(chats.setVisibility).toHaveBeenCalledWith(publicChat.id, 'public');
    expect(view).toMatchObject({ id: publicChat.id, visibility: 'public' });
  });

  it('refuses a visibility change by a non-owner', async () => {
    const { service, chats, policy } = makeService();
    policy.requireGroupOwner.mockRejectedValue(new ForbiddenException());

    await expect(service.setVisibility(GUEST, chat().id, 'public')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(chats.setVisibility).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/group.service.test.ts --silent`

Expected: FAIL because `setVisibility` is missing from the port and service.

- [ ] **Step 3: Write the failing integration test**

Create `tests/integration/messages/group-visibility.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Group visibility API', () => {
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

  it('defaults groups to private and lets the owner switch visibility', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const guest = await fixture.verifiedUser('Guest');
    const created = await app.request
      .post('/api/chats/group')
      .set(owner.headers)
      .send({ title: 'Team', members: [guest.id] });

    expect(created.status).toBe(201);
    expect(created.body.data.visibility).toBe('private');

    const changed = await app.request
      .patch(`/api/chats/${created.body.data.id}/visibility`)
      .set(owner.headers)
      .send({ visibility: 'public' });

    expect(changed.status).toBe(200);
    expect(changed.body.data.visibility).toBe('public');

    const listed = await app.request.get('/api/chats').set(guest.headers);
    expect(listed.body.data.find((chat: { id: string }) => chat.id === created.body.data.id)).toMatchObject({
      visibility: 'public',
    });
  });

  it('rejects non-owner changes and invalid visibility values', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const guest = await fixture.verifiedUser('Guest');
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const forbidden = await app.request
      .patch(`/api/chats/${chatId}/visibility`)
      .set(guest.headers)
      .send({ visibility: 'public' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const invalid = await app.request
      .patch(`/api/chats/${chatId}/visibility`)
      .set(owner.headers)
      .send({ visibility: 'hidden' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run tests/integration/messages/group-visibility.test.ts --silent`

Expected: FAIL with 404 because the route is not registered yet; this task only pins the expected schema/API shape.

- [ ] **Step 5: Implement persistence and service behavior**

In `src/modules/messages/logic/ports/chat.repository.ts`, add to the `ChatRepository` interface after `findById`:

```ts
  /** Updates group visibility and returns the refreshed row. */
  setVisibility(chatId: string, visibility: GroupVisibility): Promise<ChatRecord>;
```

Change the first import to:

```ts
import type {
  ChatRecord,
  ChatType,
  GroupVisibility,
} from '@/modules/messages/logic/entities/chat-record.js';
```

In `src/modules/messages/data/postgres-chat.repository.ts`, add after `findById`:

```ts
  async setVisibility(chatId: string, visibility: GroupVisibility): Promise<ChatRecord> {
    try {
      const rows = await this.db
        .update(chats)
        .set({ visibility, updatedAt: new Date() })
        .where(eq(chats.id, chatId))
        .returning(chatSelection);

      const row = rows[0];

      if (!row) {
        throw new NotFoundException('Group not found');
      }

      return this.mapper.toRecord(row);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      throw new PersistenceException('Failed to update group visibility', { cause: error });
    }
  }
```

Add `NotFoundException` to the existing `@/core/errors/http.error.js` import, and add the `GroupVisibility` type import.

In `src/modules/messages/logic/group.service.ts`:

1. Remove the imports of `ForbiddenException` and the private `requireGroup`/`requireOwner` methods.
2. Add `GroupVisibility` to the `ChatRecord` type import.
3. Add after `listMembers`:

```ts
  async setVisibility(
    ownerId: string,
    chatId: string,
    visibility: GroupVisibility,
  ): Promise<ChatView> {
    const chat = await this.policy.requireGroupOwner(chatId, ownerId);
    const updated = await this.chats.setVisibility(chat.id, visibility);

    return this.chatService.view(updated, ownerId);
  }
```

4. Replace every `await this.requireGroup(chatId);` with `await this.policy.requireGroup(chatId);`.
5. Replace every `await this.requireOwner(chatId, <caller>);` with `await this.policy.requireGroupOwner(chatId, <caller>);`.
6. Delete the two private methods `private async requireGroup(chatId: string): Promise<ChatRecord>` and `private async requireOwner(chatId: string, userId: string): Promise<void>` in their entirety (currently lines 185–201 of `src/modules/messages/logic/group.service.ts`). Do not leave duplicate owner or group checks behind.

- [ ] **Step 6: Run unit tests**

Run: `npx vitest run tests/unit/group.service.test.ts tests/unit/messaging-policy.test.ts --silent`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/modules/messages/logic/ports/chat.repository.ts src/modules/messages/data/postgres-chat.repository.ts src/modules/messages/logic/group.service.ts tests/unit/group.service.test.ts tests/integration/messages/group-visibility.test.ts
git commit -m "feat(groups): persist and expose group visibility"
```

### Task 5: Invite token factory and domain types

**Files:**
- Create: `src/modules/messages/logic/entities/group-invite-record.ts`
- Create: `src/modules/messages/logic/group-invite-token.factory.ts`
- Create: `tests/unit/group-invite-token.factory.test.ts`

**Interfaces:**
- Consumes: `node:crypto` `randomBytes`, `createHash`.
- Produces: `GroupInviteRecord`, `GeneratedGroupInviteToken`, `GroupInviteTokenFactory.generate(): GeneratedGroupInviteToken`, `GroupInviteTokenFactory.hash(token: string): string`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/group-invite-token.factory.test.ts`:

```ts
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GroupInviteTokenFactory } from '@/modules/messages/logic/group-invite-token.factory.js';

describe('GroupInviteTokenFactory', () => {
  const factory = new GroupInviteTokenFactory();

  it('generates a 32-character base64url token, lowercase hash, and 4-character hint', () => {
    const generated = factory.generate();

    expect(generated.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(generated.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(generated.tokenHint).toHaveLength(4);
    expect(generated.tokenHint).toBe(generated.token.slice(-4));
    expect(generated.tokenHash).toBe(
      createHash('sha256').update(generated.token).digest('hex'),
    );
  });

  it('generates different tokens on repeated calls and hashes arbitrary path values', () => {
    const first = factory.generate();
    const second = factory.generate();

    expect(first.token).not.toBe(second.token);
    expect(factory.hash('rotated-or-invalid-token')).toMatch(/^[0-9a-f]{64}$/);
    expect(factory.hash('rotated-or-invalid-token')).not.toBe('rotated-or-invalid-token');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/group-invite-token.factory.test.ts --silent`

Expected: FAIL because the factory and entity are missing.

- [ ] **Step 3: Write minimal implementation**

Create `src/modules/messages/logic/entities/group-invite-record.ts`:

```ts
/** The persisted half of a group invite: no raw token is ever stored. */
export class GroupInviteRecord {
  constructor(
    readonly chatId: string,
    readonly tokenHash: string,
    readonly tokenHint: string,
    readonly createdById: string | null,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {}
}

export interface GeneratedGroupInviteToken {
  readonly token: string;
  readonly tokenHash: string;
  readonly tokenHint: string;
}
```

Create `src/modules/messages/logic/group-invite-token.factory.ts`:

```ts
import { createHash, randomBytes } from 'node:crypto';
import { injectable } from 'inversify';
import type { GeneratedGroupInviteToken } from '@/modules/messages/logic/entities/group-invite-record.js';

/** Creates opaque invite tokens and their one-way lookup digest. */
@injectable()
export class GroupInviteTokenFactory {
  generate(): GeneratedGroupInviteToken {
    const token = randomBytes(24).toString('base64url');

    return {
      token,
      tokenHash: this.hash(token),
      tokenHint: token.slice(-4),
    };
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/group-invite-token.factory.test.ts --silent`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/messages/logic/entities/group-invite-record.ts src/modules/messages/logic/group-invite-token.factory.ts tests/unit/group-invite-token.factory.test.ts
git commit -m "feat(groups): add hashed invite token factory"
```

### Task 6: Group invite repository

**Files:**
- Modify: `src/modules/messages/messages.types.ts`
- Modify: `src/modules/messages/messages.container.ts`
- Create: `src/modules/messages/logic/ports/group-invite.repository.ts`
- Create: `src/modules/messages/data/group-invite.mapper.ts`
- Create: `src/modules/messages/data/postgres-group-invite.repository.ts`
- Create: `tests/integration/messages/group-invite-repository.test.ts`

**Interfaces:**
- Consumes: `groupInvites` Drizzle table, `GroupInviteRecord`, `PostgresErrorInspector`.
- Produces: `GroupInviteRepository` with `findByChatId`, `findByTokenHash`, `upsert`, `delete`; bound as `MESSAGES_TYPES.GroupInviteRepository`.

- [ ] **Step 1: Write the failing test**

Create `tests/integration/messages/group-invite-repository.test.ts`:

```ts
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chats, groupInvites } from '@/core/database/schema/index.js';
import { UniqueConstraintException } from '@/core/errors/repository.error.js';
import type { GroupInviteRepository } from '@/modules/messages/logic/ports/group-invite.repository.js';
import { MessagesContainer } from '@/modules/messages/messages.container.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

const hash = (token: string): string => createHash('sha256').update(token).digest('hex');

describe('GroupInviteRepository', () => {
  let app: TestApp;
  let auth: AuthFixture;
  let invites: GroupInviteRepository;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
    const container = new MessagesContainer(app.container);
    invites = container.get(MESSAGES_TYPES.GroupInviteRepository);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  async function group(): Promise<{ chatId: string; ownerId: string }> {
    const owner = await auth.createUser();
    const rows = await app.db
      .insert(chats)
      .values({ type: 'group', title: 'Team', directKey: null, createdBy: owner.id })
      .returning({ id: chats.id });
    const chatId = rows[0]?.id;

    if (!chatId) {
      throw new Error('Expected a group row');
    }

    return { chatId, ownerId: owner.id };
  }

  it('upserts one row per group, rotates the hash, and deletes idempotently', async () => {
    const { chatId, ownerId } = await group();
    const firstHash = hash('first-token-value-0000000000000000');
    const secondHash = hash('second-token-value-000000000000000');

    const first = await invites.upsert({
      chatId,
      createdById: ownerId,
      tokenHash: firstHash,
      tokenHint: 'st-0',
    });
    expect(first).toMatchObject({ chatId, tokenHash: firstHash, tokenHint: 'st-0' });

    const rotated = await invites.upsert({
      chatId,
      createdById: ownerId,
      tokenHash: secondHash,
      tokenHint: '0000',
    });
    expect(rotated.tokenHash).toBe(secondHash);
    expect(await invites.findByChatId(chatId)).toMatchObject({ tokenHash: secondHash });
    expect(await invites.findByTokenHash(firstHash)).toBeNull();
    expect(await invites.findByTokenHash(secondHash)).toMatchObject({ chatId });

    expect(await invites.delete(chatId)).toBe(true);
    expect(await invites.delete(chatId)).toBe(false);
    expect(await invites.findByChatId(chatId)).toBeNull();
  });

  it('stores only a hash and hint, wraps unique violations, and cascades on group deletion', async () => {
    const { chatId, ownerId } = await group();
    const tokenHash = hash('unique-token-value-00000000000000');

    await invites.upsert({ chatId, createdById: ownerId, tokenHash, tokenHint: '0000' });

    const columns = await app.pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'group_invites' ORDER BY column_name`,
    );
    expect(columns.rows.map((row) => row.column_name)).not.toContain('token');
    expect(columns.rows.map((row) => row.column_name)).toContain('token_hash');
    expect(columns.rows.map((row) => row.column_name)).toContain('token_hint');

    const other = await group();
    await expect(
      invites.upsert({
        chatId: other.chatId,
        createdById: other.ownerId,
        tokenHash,
        tokenHint: '0000',
      }),
    ).rejects.toBeInstanceOf(UniqueConstraintException);

    const stored = await app.db
      .select({ hash: groupInvites.tokenHash })
      .from(groupInvites)
      .where(eq(groupInvites.tokenHash, tokenHash));
    expect(stored).toHaveLength(1);

    await app.pool.query('DELETE FROM chats WHERE id = $1', [chatId]);
    expect(await invites.findByChatId(chatId)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/messages/group-invite-repository.test.ts --silent`

Expected: FAIL because `MESSAGES_TYPES.GroupInviteRepository` and the repository files do not exist.

- [ ] **Step 3: Implement port, mapper, and repository**

In `src/modules/messages/messages.types.ts`, add after `MessageMentionRepository`:

```ts
  GroupInviteRepository: Symbol.for('Messages.GroupInviteRepository'),
```

Create `src/modules/messages/logic/ports/group-invite.repository.ts`:

```ts
import type { GroupInviteRecord } from '@/modules/messages/logic/entities/group-invite-record.js';

export interface GroupInviteUpsertInput {
  chatId: string;
  createdById: string;
  tokenHash: string;
  tokenHint: string;
}

export interface GroupInviteRepository {
  findByChatId(chatId: string): Promise<GroupInviteRecord | null>;

  findByTokenHash(tokenHash: string): Promise<GroupInviteRecord | null>;

  upsert(input: GroupInviteUpsertInput): Promise<GroupInviteRecord>;

  delete(chatId: string): Promise<boolean>;
}
```

Create `src/modules/messages/data/group-invite.mapper.ts`:

```ts
import type { InferSelectModel } from 'drizzle-orm';
import { groupInvites } from '@/core/database/schema/index.js';
import { GroupInviteRecord } from '@/modules/messages/logic/entities/group-invite-record.js';

/** Explicit column selection for the `group_invites` table. */
export const groupInviteSelection = {
  chatId: groupInvites.chatId,
  tokenHash: groupInvites.tokenHash,
  tokenHint: groupInvites.tokenHint,
  createdById: groupInvites.createdBy,
  createdAt: groupInvites.createdAt,
  updatedAt: groupInvites.updatedAt,
} as const;

export type GroupInviteRow = Pick<
  InferSelectModel<typeof groupInvites>,
  keyof typeof groupInviteSelection
>;

export class GroupInviteMapper {
  toRecord(row: GroupInviteRow): GroupInviteRecord {
    return new GroupInviteRecord(
      row.chatId,
      row.tokenHash,
      row.tokenHint,
      row.createdById,
      row.createdAt,
      row.updatedAt,
    );
  }
}
```

Create `src/modules/messages/data/postgres-group-invite.repository.ts`:

```ts
import { eq } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { PostgresErrorInspector } from '@/core/database/database.error-inspector.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { groupInvites } from '@/core/database/schema/index.js';
import { PersistenceException } from '@/core/errors/repository.error.js';
import {
  GroupInviteMapper,
  groupInviteSelection,
} from '@/modules/messages/data/group-invite.mapper.js';
import type { GroupInviteRecord } from '@/modules/messages/logic/entities/group-invite-record.js';
import type {
  GroupInviteRepository,
  GroupInviteUpsertInput,
} from '@/modules/messages/logic/ports/group-invite.repository.js';

/** PostgreSQL persistence for the single active invite per group. */
@injectable()
export class PostgresGroupInviteRepository implements GroupInviteRepository {
  private readonly mapper = new GroupInviteMapper();
  private readonly inspector = new PostgresErrorInspector();

  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async findByChatId(chatId: string): Promise<GroupInviteRecord | null> {
    try {
      const rows = await this.db
        .select(groupInviteSelection)
        .from(groupInvites)
        .where(eq(groupInvites.chatId, chatId))
        .limit(1);

      return rows[0] ? this.mapper.toRecord(rows[0]) : null;
    } catch (error) {
      throw new PersistenceException('Failed to load group invite', { cause: error });
    }
  }

  async findByTokenHash(tokenHash: string): Promise<GroupInviteRecord | null> {
    try {
      const rows = await this.db
        .select(groupInviteSelection)
        .from(groupInvites)
        .where(eq(groupInvites.tokenHash, tokenHash))
        .limit(1);

      return rows[0] ? this.mapper.toRecord(rows[0]) : null;
    } catch (error) {
      throw new PersistenceException('Failed to resolve group invite', { cause: error });
    }
  }

  async upsert(input: GroupInviteUpsertInput): Promise<GroupInviteRecord> {
    try {
      const rows = await this.db
        .insert(groupInvites)
        .values({
          chatId: input.chatId,
          tokenHash: input.tokenHash,
          tokenHint: input.tokenHint,
          createdBy: input.createdById,
        })
        .onConflictDoUpdate({
          target: groupInvites.chatId,
          set: {
            tokenHash: input.tokenHash,
            tokenHint: input.tokenHint,
            updatedAt: new Date(),
          },
        })
        .returning(groupInviteSelection);

      const row = rows[0];

      if (!row) {
        throw new PersistenceException('PostgreSQL did not return the group invite');
      }

      return this.mapper.toRecord(row);
    } catch (error) {
      if (error instanceof PersistenceException) {
        throw error;
      }

      if (this.inspector.isUniqueViolation(error)) {
        throw new UniqueConstraintException(
          this.inspector.constraintName(error) ?? 'group_invites_token_hash_unique',
          { cause: error },
        );
      }

      throw new PersistenceException('Failed to store group invite', { cause: error });
    }
  }

  async delete(chatId: string): Promise<boolean> {
    try {
      const rows = await this.db
        .delete(groupInvites)
        .where(eq(groupInvites.chatId, chatId))
        .returning({ chatId: groupInvites.chatId });

      return rows.length > 0;
    } catch (error) {
      throw new PersistenceException('Failed to revoke group invite', { cause: error });
    }
  }
}
```

Add `UniqueConstraintException` to the `@/core/errors/repository.error.js` import.

In `src/modules/messages/messages.container.ts`, add imports:

```ts
import { PostgresGroupInviteRepository } from '@/modules/messages/data/postgres-group-invite.repository.js';
import type { GroupInviteRepository } from '@/modules/messages/logic/ports/group-invite.repository.js';
```

Add this binding after `MessageMentionRepository`:

```ts
    this.bind<GroupInviteRepository>(MESSAGES_TYPES.GroupInviteRepository)
      .to(PostgresGroupInviteRepository)
      .inSingletonScope();
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/messages/group-invite-repository.test.ts --silent`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/messages/messages.types.ts src/modules/messages/messages.container.ts src/modules/messages/logic/ports/group-invite.repository.ts src/modules/messages/data/group-invite.mapper.ts src/modules/messages/data/postgres-group-invite.repository.ts tests/integration/messages/group-invite-repository.test.ts
git commit -m "feat(groups): add group invite repository"
```

### Task 7: Invitee-only membership admission

**Files:**
- Modify: `src/modules/messages/logic/ports/chat-member.repository.ts`
- Modify: `src/modules/messages/data/postgres-chat-member.repository.ts`
- Modify: `tests/integration/messages/messaging-repositories.test.ts`

**Interfaces:**
- Consumes: `ChatMemberMapper`, `chatMemberSelection`, `chats` row lock, `chat_members` composite PK.
- Produces: `ChatMemberRepository.addInvitee(chatId: string, userIds: readonly string[], maxMembers: number): Promise<{ added: ChatMemberRecord[]; full: boolean }>`; on conflict it clears `left_at`, refreshes `joined_at`, and forces `role: 'member'` while preserving read/mute/timer fields.

This method exists so owner-initiated re-add keeps an admin role (documented in `README.md`) while invite redemption satisfies spec §8.5, “Left members are reactivated as `member`”. It reuses the same row-lock/capacity algorithm as `addMany` and is the capacity authority for invites.

- [ ] **Step 1: Write the failing test**

Append this test to `tests/integration/messages/messaging-repositories.test.ts` before the final `});`:

```ts
  it('reactivates a soft-left admin as a member for invite redemption, preserving preferences', async () => {
    const owner = await auth.createUser();
    const formerAdmin = await auth.createUser();
    const chat = await chats.createGroup(
      { type: 'group', title: 'Team', directKey: null, createdBy: owner.id },
      owner.id,
      [formerAdmin.id],
    );
    expect(await members.setRole(chat.id, formerAdmin.id, 'admin')).toMatchObject({
      role: 'admin',
    });
    await members.markRead(chat.id, formerAdmin.id, '00000000-0000-7000-8000-000000000001');
    await members.setMute(chat.id, formerAdmin.id, new Date(), null);
    await members.setSelfDestructPreset(chat.id, formerAdmin.id, '7d');
    const before = await members.find(chat.id, formerAdmin.id);
    expect(before?.role).toBe('admin');
    await members.softLeave(chat.id, formerAdmin.id, new Date());

    const added = await members.addInvitee(chat.id, [formerAdmin.id], 3);

    expect(added.full).toBe(false);
    expect(added.added).toHaveLength(1);
    expect(added.added[0]).toMatchObject({ userId: formerAdmin.id, role: 'member', leftAt: null });
    expect(added.added[0]?.lastReadMessageId).toBe(before?.lastReadMessageId);
    expect(added.added[0]?.mutedAt).toEqual(before?.mutedAt);
    expect(added.added[0]?.selfDestructPreset).toBe('7d');

    const ownerAdd = await members.addMany(chat.id, [formerAdmin.id], 3);
    expect(await members.listByChat(chat.id)).toHaveLength(2);
    expect(ownerAdd.full).toBe(false);
  });
```

The final `ownerAdd` call asserts that existing `addMany` behavior still treats an already-active member as a no-op; it does not re-check role.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/messages/messaging-repositories.test.ts --silent`

Expected: FAIL because `addInvitee` is not declared.

- [ ] **Step 3: Implement the port method**

In `src/modules/messages/logic/ports/chat-member.repository.ts`, add after `addMany`:

```ts
  /**
   * Invite-redemption admission. Uses the same chat-row lock and cap as
   * `addMany`, but a reactivated row is forced to `member`; read/mute/timer
   * state is preserved.
   */
  addInvitee(
    chatId: string,
    userIds: readonly string[],
    maxMembers: number,
  ): Promise<{ added: ChatMemberRecord[]; full: boolean }>;
```

- [ ] **Step 4: Implement the repository method**

In `src/modules/messages/data/postgres-chat-member.repository.ts`, add after `addMany`:

```ts
  async addInvitee(
    chatId: string,
    userIds: readonly string[],
    maxMembers: number,
  ): Promise<{ added: ChatMemberRecord[]; full: boolean }> {
    const uniqueIds = [...new Set(userIds.map((id) => id.toLowerCase()))];

    if (uniqueIds.length === 0) {
      return { added: [], full: false };
    }

    try {
      return await this.db.transaction(async (tx) => {
        const locked = await tx
          .select({ id: chats.id })
          .from(chats)
          .where(eq(chats.id, chatId))
          .limit(1)
          .for('update');

        if (!locked[0]) {
          throw new PersistenceException('Failed to add invitee: chat not found');
        }

        const active = await tx
          .select({ userId: chatMembers.userId })
          .from(chatMembers)
          .where(and(eq(chatMembers.chatId, chatId), isNull(chatMembers.leftAt)));
        const activeIds = new Set(active.map((row) => row.userId));
        const newcomers = uniqueIds.filter((id) => !activeIds.has(id));

        if (activeIds.size + newcomers.length > maxMembers) {
          return { added: [], full: true };
        }

        const added: ChatMemberRecord[] = [];

        for (const userId of newcomers) {
          const rows = await tx
            .insert(chatMembers)
            .values({ chatId, userId, role: 'member' })
            .onConflictDoUpdate({
              target: [chatMembers.chatId, chatMembers.userId],
              set: { role: 'member', leftAt: null, joinedAt: sql`now()` },
            })
            .returning(chatMemberSelection);

          const row = rows[0];

          if (!row) {
            throw new PersistenceException('PostgreSQL did not return the invited membership');
          }

          added.push(this.mapper.toRecord(row));
        }

        return { added, full: false };
      });
    } catch (error) {
      if (error instanceof PersistenceException) {
        throw error;
      }

      throw new PersistenceException('Failed to add invitee', { cause: error });
    }
  }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/integration/messages/messaging-repositories.test.ts --silent`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/modules/messages/logic/ports/chat-member.repository.ts src/modules/messages/data/postgres-chat-member.repository.ts tests/integration/messages/messaging-repositories.test.ts
git commit -m "feat(groups): add invitee membership admission"
```

### Task 8: `GroupInviteService`

**Files:**
- Modify: `src/modules/messages/messages.types.ts`
- Modify: `src/modules/messages/messages.container.ts`
- Create: `src/modules/messages/logic/group-invite.service.ts`
- Create: `tests/unit/group-invite.service.test.ts`

**Interfaces:**
- Consumes: `GroupInviteTokenFactory`, `GroupInviteRepository`, `MessagingPolicy.requireGroupOwner`/`assertPairUnblocked`, `ChatRepository.findById`, `ChatMemberRepository.find`/`listByChat`/`addInvitee`, `ChatService.view`, `AppConfig.appOrigin`/`groups.maxMembers`.
- Produces: `GroupInviteView`, `GroupInviteIssueResult`, and `GroupInviteService.get/issue/revoke/redeem`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/group-invite.service.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import {
  GroupFullException,
  GroupInviteInvalidException,
  UserBlockedException,
} from '@/core/errors/domain.error.js';
import { ForbiddenException } from '@/core/errors/http.error.js';
import type { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import type {
  GroupInviteRecord,
  GeneratedGroupInviteToken,
} from '@/modules/messages/logic/entities/group-invite-record.js';
import { GroupInviteService } from '@/modules/messages/logic/group-invite.service.js';
import type { GroupInviteTokenFactory } from '@/modules/messages/logic/group-invite-token.factory.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import type { GroupInviteRepository } from '@/modules/messages/logic/ports/group-invite.repository.js';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';

const CHAT_ID = '00000000-0000-7000-8000-000000000010';
const OWNER = '00000000-0000-7000-8000-000000000001';
const GUEST = '00000000-0000-7000-8000-000000000002';

function chat(): ChatRecord {
  return new ChatRecord(
    CHAT_ID,
    'group',
    'Team',
    null,
    OWNER,
    new Date('2026-11-21T00:00:00.000Z'),
    new Date('2026-11-21T00:00:00.000Z'),
    'private',
  );
}

function record(tokenHash: string): GroupInviteRecord {
  return new GroupInviteRecord(
    CHAT_ID,
    tokenHash,
    'abcd',
    OWNER,
    new Date('2026-11-21T00:00:00.000Z'),
    new Date('2026-11-21T00:00:00.000Z'),
  );
}

function setup() {
  const tokens = {
    generate: vi.fn<() => GeneratedGroupInviteToken>(),
    hash: vi.fn((token: string) => `hash:${token}`),
  };
  const invites = {
    findByChatId: vi.fn(),
    findByTokenHash: vi.fn(),
    upsert: vi.fn(),
    delete: vi.fn(),
  };
  const policy = {
    requireGroupOwner: vi.fn(async () => chat()),
    assertPairUnblocked: vi.fn(),
  };
  const chats = { findById: vi.fn(async () => chat()) };
  const members = {
    find: vi.fn(),
    listByChat: vi.fn(async () => [{ userId: OWNER, role: 'owner' }]),
    addInvitee: vi.fn(async () => ({ added: [{ role: 'member' }], full: false })),
  };
  const chatService = { view: vi.fn(async () => ({ id: CHAT_ID, visibility: 'private' })) };
  const config = { appOrigin: 'https://app.example/', groups: { maxMembers: 3 } } as AppConfig;

  const service = new GroupInviteService(
    tokens as unknown as GroupInviteTokenFactory,
    invites as unknown as GroupInviteRepository,
    policy as unknown as MessagingPolicy,
    chats as unknown as ChatRepository,
    members as unknown as ChatMemberRepository,
    chatService as unknown as ChatService,
    config,
  );

  return { service, tokens, invites, policy, chats, members, chatService };
}

describe('GroupInviteService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('issues the first token once and rotates later tokens', async () => {
    const { service, tokens, invites } = setup();
    tokens.generate
      .mockReturnValueOnce({ token: 'first-token', tokenHash: 'hash:first-token', tokenHint: 'st-0' })
      .mockReturnValueOnce({
        token: 'second-token',
        tokenHash: 'hash:second-token',
        tokenHint: 'ken',
      });
    invites.findByChatId.mockResolvedValueOnce(null).mockResolvedValueOnce(record('hash:first-token'));
    invites.upsert.mockImplementation(async (input) =>
      record(input.tokenHash),
    );

    const first = await service.issue(OWNER, CHAT_ID);
    expect(first.rotated).toBe(false);
    expect(first.token).toBe('first-token');
    expect(first.url).toBe('https://app.example/invite/first-token');
    expect(first.invite.tokenHint).toBe('st-0');

    const second = await service.issue(OWNER, CHAT_ID);
    expect(second.rotated).toBe(true);
    expect(second.token).toBe('second-token');
    expect(invites.upsert).toHaveBeenCalledTimes(2);
  });

  it('reads metadata only and reports a missing invite', async () => {
    const { service, invites } = setup();
    invites.findByChatId.mockResolvedValueOnce(record('hash:current')).mockResolvedValueOnce(null);

    await expect(service.get(OWNER, CHAT_ID)).resolves.toEqual({
      tokenHint: 'abcd',
      createdAt: new Date('2026-11-21T00:00:00.000Z'),
      updatedAt: new Date('2026-11-21T00:00:00.000Z'),
    });
    await expect(service.get(OWNER, CHAT_ID)).rejects.toMatchObject({
      code: 'GROUP_INVITE_NOT_FOUND',
    });
  });

  it('revokes idempotently and refuses non-owners', async () => {
    const { service, invites, policy } = setup();
    invites.delete.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(service.revoke(OWNER, CHAT_ID)).resolves.toBeUndefined();
    await expect(service.revoke(OWNER, CHAT_ID)).resolves.toBeUndefined();

    policy.requireGroupOwner.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.revoke(GUEST, CHAT_ID)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects unknown, revoked, rotated, and non-group invite tokens', async () => {
    const { service, invites, chats } = setup();
    invites.findByTokenHash.mockResolvedValueOnce(null).mockResolvedValueOnce(record('hash:old'));

    await expect(service.redeem(GUEST, 'unknown')).rejects.toMatchObject({
      code: 'GROUP_INVITE_INVALID',
    });

    chats.findById.mockResolvedValueOnce({ ...chat(), type: 'direct' });
    await expect(service.redeem(GUEST, 'old')).rejects.toMatchObject({
      code: 'GROUP_INVITE_INVALID',
    });
  });

  it('treats active members as a no-op and reactivates left members as members', async () => {
    const { service, invites, members, chatService } = setup();
    invites.findByTokenHash.mockResolvedValue(record('hash:current'));
    members.find.mockResolvedValueOnce({ userId: GUEST, role: 'member', leftAt: null });
    members.addInvitee.mockResolvedValueOnce({ added: [{ role: 'member' }], full: false });

    await expect(service.redeem(GUEST, 'current')).resolves.toEqual({
      id: CHAT_ID,
      visibility: 'private',
    });
    expect(members.addInvitee).not.toHaveBeenCalled();
    expect(chatService.view).toHaveBeenCalledWith(expect.objectContaining({ id: CHAT_ID }), GUEST);

    members.find.mockResolvedValueOnce({ userId: GUEST, role: 'admin', leftAt: new Date() });
    await service.redeem(GUEST, 'current');
    expect(members.addInvitee).toHaveBeenCalledWith(CHAT_ID, [GUEST], 3);
  });

  it('applies owner block checks and the member cap', async () => {
    const { service, invites, policy, members } = setup();
    invites.findByTokenHash.mockResolvedValue(record('hash:current'));
    members.find.mockResolvedValue(null);

    policy.assertPairUnblocked.mockRejectedValueOnce(new UserBlockedException());
    await expect(service.redeem(GUEST, 'current')).rejects.toBeInstanceOf(UserBlockedException);
    expect(members.addInvitee).not.toHaveBeenCalled();

    members.addInvitee.mockResolvedValueOnce({ added: [], full: true });
    await expect(service.redeem(GUEST, 'current')).rejects.toBeInstanceOf(GroupFullException);
  });

  it('reports a missing owner as an invalid invite', async () => {
    const { service, invites, members } = setup();
    invites.findByTokenHash.mockResolvedValue(record('hash:current'));
    members.listByChat.mockResolvedValue([]);

    await expect(service.redeem(GUEST, 'current')).rejects.toBeInstanceOf(
      GroupInviteInvalidException,
    );
  });
});
```

A group whose owner row is missing is treated the same as any other unusable invite: the caller gets `GROUP_INVITE_INVALID` with no group detail leaked.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/group-invite.service.test.ts --silent`

Expected: FAIL because `GroupInviteService` does not exist.

- [ ] **Step 3: Implement the service and bindings**

In `src/modules/messages/messages.types.ts`, add after `GroupService`:

```ts
  GroupInviteService: Symbol.for('Messages.GroupInviteService'),
  GroupInviteTokenFactory: Symbol.for('Messages.GroupInviteTokenFactory'),
```

Create `src/modules/messages/logic/group-invite.service.ts`:

```ts
import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import {
  GroupFullException,
  GroupInviteInvalidException,
  GroupInviteNotFoundException,
} from '@/core/errors/domain.error.js';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';
import type { ChatView } from '@/modules/messages/logic/entities/chat-view.js';
import type { GroupInviteRecord } from '@/modules/messages/logic/entities/group-invite-record.js';
import type { GroupInviteTokenFactory } from '@/modules/messages/logic/group-invite-token.factory.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import type { GroupInviteRepository } from '@/modules/messages/logic/ports/group-invite.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

export interface GroupInviteView {
  readonly tokenHint: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface GroupInviteIssueResult {
  readonly invite: GroupInviteView;
  readonly token: string;
  readonly url: string;
  readonly rotated: boolean;
}

/** Owns the full invite lifecycle and the token-to-membership redemption path. */
@injectable()
export class GroupInviteService {
  constructor(
    @inject(MESSAGES_TYPES.GroupInviteTokenFactory)
    private readonly tokens: GroupInviteTokenFactory,
    @inject(MESSAGES_TYPES.GroupInviteRepository)
    private readonly invites: GroupInviteRepository,
    @inject(MESSAGES_TYPES.MessagingPolicy) private readonly policy: MessagingPolicy,
    @inject(MESSAGES_TYPES.ChatRepository) private readonly chats: ChatRepository,
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
    @inject(MESSAGES_TYPES.ChatService) private readonly chatService: ChatService,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async get(viewerId: string, chatId: string): Promise<GroupInviteView> {
    await this.policy.requireGroupOwner(chatId, viewerId);
    const invite = await this.invites.findByChatId(chatId);

    if (!invite) {
      throw new GroupInviteNotFoundException();
    }

    return this.toView(invite);
  }

  async issue(viewerId: string, chatId: string): Promise<GroupInviteIssueResult> {
    const chat = await this.policy.requireGroupOwner(chatId, viewerId);
    const existing = await this.invites.findByChatId(chat.id);
    const generated = this.tokens.generate();
    const stored = await this.invites.upsert({
      chatId: chat.id,
      createdById: viewerId,
      tokenHash: generated.tokenHash,
      tokenHint: generated.tokenHint,
    });
    const origin = this.config.appOrigin.replace(/\/$/, '');

    return {
      invite: this.toView(stored),
      token: generated.token,
      url: `${origin}/invite/${generated.token}`,
      rotated: existing !== null,
    };
  }

  async revoke(viewerId: string, chatId: string): Promise<void> {
    const chat = await this.policy.requireGroupOwner(chatId, viewerId);
    await this.invites.delete(chat.id);
  }

  async redeem(userId: string, token: string): Promise<ChatView> {
    const invite = await this.invites.findByTokenHash(this.tokens.hash(token));

    if (!invite) {
      throw new GroupInviteInvalidException();
    }

    const chat = await this.chats.findById(invite.chatId);

    if (chat?.type !== 'group') {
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

    const result = await this.members.addInvitee(chat.id, [userId], this.config.groups.maxMembers);

    if (result.full) {
      throw new GroupFullException();
    }

    return this.chatService.view(chat, userId);
  }

  private toView(invite: GroupInviteRecord): GroupInviteView {
    return {
      tokenHint: invite.tokenHint,
      createdAt: invite.createdAt,
      updatedAt: invite.updatedAt,
    };
  }
}
```

In `src/modules/messages/messages.container.ts`, add imports:

```ts
import { GroupInviteService } from '@/modules/messages/logic/group-invite.service.js';
import { GroupInviteTokenFactory } from '@/modules/messages/logic/group-invite-token.factory.js';
```

Add bindings after `GroupService`:

```ts
    this.bind<GroupInviteTokenFactory>(MESSAGES_TYPES.GroupInviteTokenFactory)
      .to(GroupInviteTokenFactory)
      .inSingletonScope();
    this.bind<GroupInviteService>(MESSAGES_TYPES.GroupInviteService)
      .to(GroupInviteService)
      .inSingletonScope();
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/group-invite.service.test.ts --silent`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/messages/messages.types.ts src/modules/messages/messages.container.ts src/modules/messages/logic/group-invite.service.ts tests/unit/group-invite.service.test.ts
git commit -m "feat(groups): add group invite service"
```

### Task 9: Invite DTOs and OpenAPI contracts

**Files:**
- Modify: `src/modules/messages/web/dto/message.schemas.ts`
- Modify: `src/modules/messages/web/dto/message.openapi.ts`
- Create: `tests/unit/group-invite-schemas.test.ts`

**Interfaces:**
- Consumes: `groupVisibilitySchema`, `chatParamsSchema`, `successEnvelope`, `commonErrorResponses`, `conflictErrorResponse`, `noContentResponse`.
- Produces: `setGroupVisibilitySchema`, `inviteTokenParamsSchema`, five `messageContracts` entries, and shared `GroupInvite`/`GroupInviteIssue` response schemas.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/group-invite-schemas.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  inviteTokenParamsSchema,
  setGroupVisibilitySchema,
} from '@/modules/messages/web/dto/message.schemas.js';

describe('group invite request schemas', () => {
  it('accepts only private and public visibility', () => {
    expect(setGroupVisibilitySchema.parse({ visibility: 'private' })).toEqual({
      visibility: 'private',
    });
    expect(setGroupVisibilitySchema.parse({ visibility: 'public' })).toEqual({
      visibility: 'public',
    });
    expect(() => setGroupVisibilitySchema.parse({ visibility: 'hidden' })).toThrow();
  });

  it('accepts a bounded non-empty invite token path value', () => {
    expect(inviteTokenParamsSchema.parse({ token: 'abc_DEF-123' })).toEqual({
      token: 'abc_DEF-123',
    });
    expect(() => inviteTokenParamsSchema.parse({ token: '' })).toThrow();
    expect(() => inviteTokenParamsSchema.parse({ token: 'x'.repeat(129) })).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/group-invite-schemas.test.ts --silent`

Expected: FAIL because the schemas do not exist.

- [ ] **Step 3: Add request schemas**

In `src/modules/messages/web/dto/message.schemas.ts`, add after `groupVisibilitySchema`:

```ts
export const setGroupVisibilitySchema = z.object({
  visibility: groupVisibilitySchema,
});

/** Bounded path token: malformed-looking values still resolve to GROUP_INVITE_INVALID. */
export const inviteTokenParamsSchema = z.object({
  token: z.string().min(1).max(128),
});

export type SetGroupVisibilitySchema = z.infer<typeof setGroupVisibilitySchema>;
export type InviteTokenParamsSchema = z.infer<typeof inviteTokenParamsSchema>;
```

- [ ] **Step 4: Add OpenAPI schemas and contracts**

In `src/modules/messages/web/dto/message.openapi.ts`, add these imports from `message.schemas.js`:

```ts
  inviteTokenParamsSchema,
  setGroupVisibilitySchema,
```

Add after `groupMemberResponse`:

```ts
const groupInviteViewSchema = z
  .object({
    tokenHint: z.string().length(4),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'GroupInvite' });

const groupInviteIssueSchema = groupInviteViewSchema
  .extend({
    token: z.string(),
    url: z.url(),
    rotated: z.boolean(),
  })
  .meta({ id: 'GroupInviteIssue' });

const groupInviteResponse = successEnvelope(groupInviteViewSchema, 'GroupInviteResponse');
const groupInviteIssueResponse = successEnvelope(
  groupInviteIssueSchema,
  'GroupInviteIssueResponse',
);
```

Insert these five entries into `messageContracts` immediately after `createGroup`:

```ts
  setVisibility: {
    operationId: 'chats.setVisibility',
    tags: ['Chats'],
    summary: 'Change group visibility',
    description: 'Owner only. Visibility is metadata only; public groups are not discoverable yet.',
    security: bearerSecurity,
    request: { params: chatParamsSchema, body: setGroupVisibilitySchema },
    responses: {
      200: { description: 'The updated group', schema: chatResponse },
      ...commonErrorResponses,
    },
  },
  getInvite: {
    operationId: 'chats.getInvite',
    tags: ['Chats'],
    summary: 'Read group invite metadata',
    description: 'Owner only. Returns the token hint and timestamps; never returns the raw token.',
    security: bearerSecurity,
    request: { params: chatParamsSchema },
    responses: {
      200: { description: 'The active invite metadata', schema: groupInviteResponse },
      ...commonErrorResponses,
    },
  },
  issueInvite: {
    operationId: 'chats.issueInvite',
    tags: ['Chats'],
    summary: 'Issue or rotate a group invite',
    description:
      'Owner only. Creates the first invite with 201, or rotates it with 200. The raw token and URL are returned once.',
    security: bearerSecurity,
    request: { params: chatParamsSchema },
    responses: {
      200: { description: 'The rotated invite', schema: groupInviteIssueResponse },
      201: { description: 'The newly issued invite', schema: groupInviteIssueResponse },
      ...commonErrorResponses,
    },
  },
  revokeInvite: {
    operationId: 'chats.revokeInvite',
    tags: ['Chats'],
    summary: 'Revoke a group invite',
    description: 'Owner only. Deletes the active invite; repeating the call is a successful no-op.',
    security: bearerSecurity,
    request: { params: chatParamsSchema },
    responses: { 204: noContentResponse, ...commonErrorResponses },
  },
  joinByInvite: {
    operationId: 'chats.joinByInvite',
    tags: ['Chats'],
    summary: 'Join a group with an invite token',
    description:
      'Verified user only. Adds or reactivates the caller as a member. Unknown, revoked, and rotated tokens return 404 GROUP_INVITE_INVALID.',
    security: bearerSecurity,
    request: { params: inviteTokenParamsSchema },
    responses: {
      200: { description: 'The joined group', schema: chatResponse },
      ...commonErrorResponses,
      409: conflictErrorResponse,
    },
  },
```

- [ ] **Step 5: Run targeted tests and typecheck**

Run: `npx vitest run tests/unit/group-invite-schemas.test.ts --silent`

Expected: PASS.

Run: `npm run typecheck`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/modules/messages/web/dto/message.schemas.ts src/modules/messages/web/dto/message.openapi.ts tests/unit/group-invite-schemas.test.ts
git commit -m "feat(groups): document invite request contracts"
```

### Task 10: Controller, router, and end-to-end invite flow

**Files:**
- Modify: `src/modules/messages/web/group.controller.ts`
- Modify: `src/modules/messages/web/routes/messages.router.ts`
- Create: `tests/integration/messages/group-invites.test.ts`

**Interfaces:**
- Consumes: `setGroupVisibilitySchema`, `chatParamsSchema`, `inviteTokenParamsSchema`, `GroupService.setVisibility`, `GroupInviteService.get/issue/revoke/redeem`, `ChatViewPresenter.present`, `ApiResponse`.
- Produces: five authenticated routes under `/api/chats` and their integration coverage.

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/messages/group-invites.test.ts`:

```ts
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { TestApp } from '../../helpers/test-app.js';
import { type ApiUser, MessagingApiFixture } from './messaging-api.fixture.js';

const sha256 = (token: string): string => createHash('sha256').update(token).digest('hex');

describe('Group invite API', () => {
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

  async function users(count = 3): Promise<ApiUser[]> {
    const created: ApiUser[] = [];

    for (let index = 0; index < count; index += 1) {
      created.push(await fixture.verifiedUser(`User${index}`));
    }

    return created;
  }

  function tokenFrom(url: string): string {
    const token = new URL(url).pathname.split('/').pop();

    if (!token) {
      throw new Error(`Invite URL had no token: ${url}`);
    }

    return token;
  }

  it('runs the full owner flow with a hash-only, rotating, revocable link', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const missing = await app.request.get(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('GROUP_INVITE_NOT_FOUND');

    const issued = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(issued.status).toBe(201);
    expect(issued.body.data.url).toMatch(
      /^https?:\/\/[^\/]+\/invite\/[A-Za-z0-9_-]{32}$/,
    );
    const firstToken = tokenFrom(issued.body.data.url);

    const metadata = await app.request.get(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(metadata.status).toBe(200);
    expect(metadata.body.data).toEqual({
      tokenHint: firstToken.slice(-4),
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(JSON.stringify(metadata.body.data)).not.toContain(firstToken);

    const stored = await app.pool.query<{ token_hash: string; token_hint: string }>(
      'SELECT token_hash, token_hint FROM group_invites WHERE chat_id = $1',
      [chatId],
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]?.token_hash).toBe(sha256(firstToken));
    expect(JSON.stringify(stored.rows[0])).not.toContain(firstToken);

    const rotated = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.rotated).toBe(true);
    const secondToken = tokenFrom(rotated.body.data.url);
    expect(secondToken).not.toBe(firstToken);

    const replay = await app.request
      .post(`/api/chats/invite/${firstToken}/join`)
      .set(guest.headers);
    expect(replay.status).toBe(404);
    expect(replay.body.error.code).toBe('GROUP_INVITE_INVALID');

    const revoked = await app.request.delete(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(revoked.status).toBe(204);

    const afterRevoke = await app.request
      .post(`/api/chats/invite/${secondToken}/join`)
      .set(guest.headers);
    expect(afterRevoke.status).toBe(404);
    expect(afterRevoke.body.error.code).toBe('GROUP_INVITE_INVALID');

    const repeatRevoke = await app.request.delete(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(repeatRevoke.status).toBe(204);
  });

  it('joins a verified user, is idempotent for active members, and reactivates leavers', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);
    const issued = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    const token = tokenFrom(issued.body.data.url);

    const active = await app.request.post(`/api/chats/invite/${token}/join`).set(guest.headers);
    expect(active.status).toBe(200);
    expect(active.body.data).toMatchObject({ id: chatId, type: 'group', visibility: 'private' });

    const ownerJoin = await app.request.post(`/api/chats/invite/${token}/join`).set(owner.headers);
    expect(ownerJoin.status).toBe(200);

    const leave = await app.request.post(`/api/chats/${chatId}/leave`).set(guest.headers);
    expect(leave.status).toBe(204);

    const rejoined = await app.request.post(`/api/chats/invite/${token}/join`).set(guest.headers);
    expect(rejoined.status).toBe(200);
    expect((await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers)).body.data).toHaveLength(2);
  });

  it('refuses non-owners and unauthenticated management calls', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const anonymousIssue = await app.request.post(`/api/chats/${chatId}/invite`);
    expect(anonymousIssue.status).toBe(401);
    expect(anonymousIssue.body.error.code).toBe('UNAUTHORIZED');

    for (const response of [
      await app.request.get(`/api/chats/${chatId}/invite`).set(guest.headers),
      await app.request.post(`/api/chats/${chatId}/invite`).set(guest.headers),
      await app.request.delete(`/api/chats/${chatId}/invite`).set(guest.headers),
    ]) {
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('applies owner blocks and GROUP_MAX_MEMBERS during redemption', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', []);

    const issued = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    const token = tokenFrom(issued.body.data.url);

    await fixture.block(owner.id, guest.id);
    const blocked = await app.request.post(`/api/chats/invite/${token}/join`).set(guest.headers);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('USER_BLOCKED');

    await app.pool.query('DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [
      owner.id,
      guest.id,
    ]);

    const config = app.container.get<AppConfig>(CORE_TYPES.Config);
    const originalMax = config.groups.maxMembers;
    (config.groups as { maxMembers: number }).maxMembers = 1;

    try {
      const full = await app.request.post(`/api/chats/invite/${token}/join`).set(guest.headers);
      expect(full.status).toBe(409);
      expect(full.body.error.code).toBe('GROUP_FULL');
    } finally {
      (config.groups as { maxMembers: number }).maxMembers = originalMax;
    }
  });

  it('keeps public visibility metadata-only and direct chats without a visibility field', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const changed = await app.request
      .patch(`/api/chats/${chatId}/visibility`)
      .set(owner.headers)
      .send({ visibility: 'public' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.visibility).toBe('public');

    const directId = await fixture.openDirectChat(guest.id, owner.headers);
    const directList = await app.request.get('/api/chats').set(owner.headers);
    const direct = directList.body.data.find((chat: { id: string }) => chat.id === directId);
    expect(direct.visibility).toBeNull();
    expect(direct.type).toBe('direct');
  });

  it('registers all five invite operations in OpenAPI', async () => {
    const response = await app.request.get('/api/openapi.json');
    expect(response.status).toBe(200);
    const paths = response.body.paths as Record<
      string,
      Partial<Record<'get' | 'post' | 'patch' | 'delete', { operationId: string }>>
    >;

    expect(paths['/api/chats/:chatId/visibility']?.patch?.operationId).toBe(
      'chats.setVisibility',
    );
    expect(paths['/api/chats/:chatId/invite']?.get?.operationId).toBe('chats.getInvite');
    expect(paths['/api/chats/:chatId/invite']?.post?.operationId).toBe('chats.issueInvite');
    expect(paths['/api/chats/:chatId/invite']?.delete?.operationId).toBe('chats.revokeInvite');
    expect(paths['/api/chats/invite/:token/join']?.post?.operationId).toBe('chats.joinByInvite');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/messages/group-invites.test.ts --silent`

Expected: FAIL with 404s because the routes are not registered.

- [ ] **Step 3: Add controller handlers**

In `src/modules/messages/web/group.controller.ts`, update imports:

```ts
import type { GroupService } from '@/modules/messages/logic/group.service.js';
import type {
  GroupInviteIssueResult,
  GroupInviteService,
  GroupInviteView,
} from '@/modules/messages/logic/group-invite.service.js';
import {
  addGroupMembersSchema,
  chatParamsSchema,
  createGroupSchema,
  inviteTokenParamsSchema,
  memberParamsSchema,
  setGroupVisibilitySchema,
} from '@/modules/messages/web/dto/message.schemas.js';
```

Add the constructor parameter after `groups`:

```ts
    @inject(MESSAGES_TYPES.GroupInviteService) private readonly invites: GroupInviteService,
```

Add these handlers before `create`:

```ts
  setVisibility: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const { visibility } = setGroupVisibilitySchema.parse(req.body);
    const view = await this.groups.setVisibility(this.requireUser(req).id, chatId, visibility);
    this.response.ok(res, this.presenter.present(view));
  };

  getInvite: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const invite = await this.invites.get(this.requireUser(req).id, chatId);
    this.response.ok(res, this.presentInvite(invite));
  };

  issueInvite: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const result = await this.invites.issue(this.requireUser(req).id, chatId);
    this.response.send(res, result.rotated ? 200 : 201, this.presentIssue(result));
  };

  revokeInvite: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    await this.invites.revoke(this.requireUser(req).id, chatId);
    this.response.noContent(res);
  };

  joinByInvite: RequestHandler = async (req, res) => {
    const { token } = inviteTokenParamsSchema.parse(req.params);
    const view = await this.invites.redeem(this.requireUser(req).id, token);
    this.response.ok(res, this.presenter.present(view));
  };
```

Add these private presenters before `requireUser`:

```ts
  private presentInvite(invite: GroupInviteView) {
    return {
      tokenHint: invite.tokenHint,
      createdAt: invite.createdAt.toISOString(),
      updatedAt: invite.updatedAt.toISOString(),
    };
  }

  private presentIssue(result: GroupInviteIssueResult) {
    return {
      ...this.presentInvite(result.invite),
      token: result.token,
      url: result.url,
      rotated: result.rotated,
    };
  }
```

- [ ] **Step 4: Register routes before the existing group routes**

In `src/modules/messages/web/routes/messages.router.ts`, insert immediately after `this.router.use(scope.handle);`:

```ts
    routes.post(
      '/invite/:token/join',
      messageContracts.joinByInvite,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .joinByInvite(req, res, next),
    );

    routes.patch(
      '/:chatId/visibility',
      messageContracts.setVisibility,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .setVisibility(req, res, next),
    );

    routes.get(
      '/:chatId/invite',
      messageContracts.getInvite,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) =>
        req.container.get<GroupController>(MESSAGES_TYPES.GroupController).getInvite(req, res, next),
    );

    routes.post(
      '/:chatId/invite',
      messageContracts.issueInvite,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .issueInvite(req, res, next),
    );

    routes.delete(
      '/:chatId/invite',
      messageContracts.revokeInvite,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .revokeInvite(req, res, next),
    );
```

- [ ] **Step 5: Run integration tests**

Run: `npx vitest run tests/integration/messages/group-invites.test.ts tests/integration/messages/group-visibility.test.ts --silent`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/modules/messages/web/group.controller.ts src/modules/messages/web/routes/messages.router.ts tests/integration/messages/group-invites.test.ts
git commit -m "feat(groups): add visibility and invite routes"
```

### Task 11: README, full verification, and live smoke

**Files:**
- Modify: `README.md`
- No source files in this task.

**Interfaces:**
- Consumes: all routes and behavior from Tasks 1–10.
- Produces: public documentation for Phase 3.3 and a recorded verification pass.

- [ ] **Step 1: Add route rows**

In the `/api/chats` route table in `README.md`, add these rows after `POST /api/chats/group`:

```markdown
| `PATCH`  | `/api/chats/:chatId/visibility`             | Change group visibility (owner only)                                   |
| `GET`    | `/api/chats/:chatId/invite`                 | Read invite metadata and token hint (owner only)                       |
| `POST`   | `/api/chats/:chatId/invite`                 | Issue or rotate a group invite (owner only)                            |
| `DELETE` | `/api/chats/:chatId/invite`                 | Revoke a group invite (owner only, idempotent)                         |
| `POST`   | `/api/chats/invite/:token/join`             | Join a group with an invite token (verified user)                      |
```

- [ ] **Step 2: Add the behavior paragraph**

Insert after the paragraph ending “Membership changes do not change chat-list ordering.”:

```markdown
Groups are private by default. The owner may `PATCH .../visibility` with
`{ "visibility": "private" }` or `{ "visibility": "public" }`; the flag is
returned on group chat views and is metadata only until global discovery ships.
One reusable invite link is active per group. `POST .../invite` returns the raw
token and `${APP_ORIGIN}/invite/{token}` URL once (201 on first issue, 200 on
rotation); `GET .../invite` returns only the token hint and timestamps. Only the
SHA-256 hash is stored, so a lost link must be replaced by rotation. Rotation or
`DELETE .../invite` invalidates earlier links immediately. A verified user with a
valid link joins as a member immediately; an active member is a no-op, a
soft-left member is reactivated as `member` with read/mute state preserved, and
owner blocks plus `GROUP_MAX_MEMBERS` still return `403 USER_BLOCKED` or
`409 GROUP_FULL`. Unknown, revoked, and rotated tokens return
`404 GROUP_INVITE_INVALID`.
```

- [ ] **Step 3: Run static and migration verification**

Run:

```bash
npm run typecheck
npm run build
npm run db:check
```

Expected: all PASS.

- [ ] **Step 4: Run the full test suite**

Run: `npx vitest run --silent`

Expected: PASS, including the new group visibility, invite repository, invitee admission, invite service, schema, controller, and integration tests.

- [ ] **Step 5: Run lint and the aggregate verify command**

Run: `npm run lint`

Expected: the only remaining failures are the known pre-existing errors in `tests/unit/is-prime.test.ts` and the pre-existing warning in `src/modules/messages/logic/self-destruct-timer.ts`. Do not fix them in this phase.

Run: `npm run verify`

Expected: typecheck, build, and tests pass; the aggregate command stops at the pre-existing lint failure. Report this caveat rather than claiming `verify` is green.

- [ ] **Step 6: Live HTTP smoke**

Run:

```bash
docker compose up -d postgres redis minio storage-init
npm run db:migrate
npm run dev
```

In a second shell, run:

```bash
curl -fsS http://localhost:4000/health/live
curl -fsS http://localhost:4000/api/openapi.json | node -e "let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{const p=JSON.parse(s).paths;const ids=['chats.setVisibility','chats.getInvite','chats.issueInvite','chats.revokeInvite','chats.joinByInvite'];for(const id of ids){if(!JSON.stringify(p).includes(id))throw new Error('missing '+id)}console.log('group invite routes documented')})"
curl -sS -o /tmp/opencode/group-invite-unauth.json -w '%{http_code}\n' -X POST http://localhost:4000/api/chats/00000000-0000-7000-8000-000000000099/invite
```

Expected: health returns `ok`, OpenAPI check prints `group invite routes documented`, and the unauthenticated invite request returns `401` with `UNAUTHORIZED`.

Stop the API process and remove `/tmp/opencode/group-invite-unauth.json`:

```bash
pkill -f 'tsx watch src/index.ts' || true
rm -f /tmp/opencode/group-invite-unauth.json
```

No temporary users are created by this smoke.

- [ ] **Step 7: Commit documentation**

```bash
git add README.md
git commit -m "docs: document group privacy and invite links"
```
