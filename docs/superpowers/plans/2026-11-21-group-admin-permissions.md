# Group admin roles and fixed permissions — implementation plan

> **For OpenCode:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task.

**Spec:** `docs/superpowers/specs/2026-11-21-group-admin-permissions-design.md`
**Starting point:** local `main` at `c302dc6`, tracked tree clean, nothing pushed.
**Execution method:** ask the user to choose inline execution or subagent-driven execution before Task 1.

**Goal:** make the existing `admin` role assignable by the group owner and enforce the fixed
owner/admin/member matrix for group messaging, without changing direct or secret chats.

**Architecture:** add one owner-only error code, one active-row role update in the existing
membership repository, one dedicated `GroupPermissionService`, two `GroupService` methods, two
documented HTTP routes, and permission calls in `MessageService`/`SearchService`. No new module,
table, column, migration, configuration value, or `/api/groups` surface.

**Tech Stack:** Node 24, TypeScript 7, ESM with `@/...` aliases and explicit `.js` relative
imports, Express 5, Inversify 8 child containers, Drizzle ORM, Zod, Vitest/Supertest, Biome.

## Global Constraints

- Follow `AGENTS.md`: classes for behavior, constructor injection through `MESSAGES_TYPES`, ports in
  `logic/ports`, Drizzle confined to `data/`, no Express types in logic/data layers.
- Use `@/...` imports with `.js` extensions on relative imports; single quotes, semicolons, trailing
  commas, 2-space indentation, 100-character width.
- Use `unknown` instead of `any`; do not add module-level helper functions except framework
  callbacks or declarative values. Put helpers as private class methods.
- All JSON successes go through `ApiResponse`; use `response.ok(res, view)` for the new `200`s. Do
  not call `res.json` directly.
- Domain errors carry no status. Only `ErrorMapper` chooses HTTP status codes.
- Do not add a migration, `.env.example` entry, new table, new column, or new index.
  `chat_members.role` already permits `admin`.
- Direct and secret chats must remain byte-for-byte behavior-compatible for send/edit/delete/read.
  `GroupPermissionService` methods are no-ops outside `type = 'group'`.
- The owner role is unique and immutable. New role changes may only target `member`/`admin`.
- Owner-only role routes are idempotent: a repeated promote/demote returns `200` without a write.
- Controllers are request-scoped and resolved from `req.container`. Services remain singleton
  bindings in the messages child container.
- Do not run multiple Vitest processes concurrently against the shared test database.
- Do not push. Commit locally on `main` after each task.
- `plan.md` at the repository root is untracked/gitignored; do not commit it.
- Markdown under `docs/superpowers/` is gitignored, so the plan and spec commits require
  `git add -f`. The spec is already committed at `c302dc6`.

## Review Focus

These are the behaviors a reviewer should verify explicitly before merge:

1. Owner immutability: promote/demote target owner, including uppercase UUID input, returns
   `409 OWNER_ROLE_IMMUTABLE` and calls no role write.
2. Authorization: non-owner promote/demote returns `403`; missing or soft-left target returns
   `404`; non-group target returns `404`.
3. Idempotence: repeated promote/demote returns `200` with unchanged role and does not call
   `setRole` twice.
4. Repository: `setRole` updates only `role` on an active row, returns `null` for a soft-left row,
   and preserves `joinedAt`, `leftAt`, read watermark, mute, and self-destruct state.
5. Matrix: members cannot change others' messages; admins can change members' and other admins'
   non-owner messages; admins cannot change owner messages; owner can change any message.
6. Direct/secret chats keep sender-only edit/delete and never consult group role rules.
7. Media: active group members receive signed download URLs from list/search; soft-left members and
   outsiders cannot obtain new URLs because read paths reject them first.
8. OpenAPI: both new routes are registered through `DocumentedRouter` with unique operation IDs
   `chats.promoteAdmin` and `chats.demoteAdmin`, and the shared error enum contains
   `OWNER_ROLE_IMMUTABLE`.

## File Structure

Modify:

- `src/core/errors/error-code.ts`
- `src/core/errors/domain.error.ts`
- `src/core/errors/error-mapper.ts`
- `src/modules/messages/logic/ports/chat-member.repository.ts`
- `src/modules/messages/data/postgres-chat-member.repository.ts`
- `src/modules/messages/messages.types.ts`
- `src/modules/messages/logic/group.service.ts`
- `src/modules/messages/logic/message.service.ts`
- `src/modules/messages/logic/search.service.ts`
- `src/modules/messages/messages.container.ts`
- `src/modules/messages/web/group.controller.ts`
- `src/modules/messages/web/dto/message.openapi.ts`
- `src/modules/messages/web/routes/messages.router.ts`
- `tests/unit/group-config-and-errors.test.ts`
- `tests/unit/group.service.test.ts`
- `tests/unit/message-media.service.test.ts`
- `tests/unit/search.service.test.ts`
- `tests/integration/messages/messaging-repositories.test.ts`
- `README.md`

Create:

- `src/modules/messages/logic/group-permission.service.ts`
- `tests/unit/group-permission.service.test.ts`
- `tests/integration/messages/group-admin-permissions.test.ts`

---

## Task 1: Add the owner-role immutable error

**Files:**

- Modify `src/core/errors/error-code.ts`
- Modify `src/core/errors/domain.error.ts`
- Modify `src/core/errors/error-mapper.ts`
- Modify `tests/unit/group-config-and-errors.test.ts`

**Step 1: Write the failing test**

In `tests/unit/group-config-and-errors.test.ts`, change the domain-error import to include
`OwnerRoleImmutableException`:

```ts
import {
  GroupFullException,
  OwnerCannotLeaveException,
  OwnerRoleImmutableException,
} from '@/core/errors/domain.error.js';
```

Append this test inside `describe('group error mapping')`:

```ts
  it('maps owner-role-immutable to 409 with a distinct code', () => {
    expect(mapper.map(new OwnerRoleImmutableException())).toMatchObject({
      status: 409,
      code: ErrorCode.OWNER_ROLE_IMMUTABLE,
    });
  });
```

**Step 2: Run the test to verify it fails**

```bash
npx vitest run tests/unit/group-config-and-errors.test.ts
```

Expected: failure because `OwnerRoleImmutableException` and
`ErrorCode.OWNER_ROLE_IMMUTABLE` do not exist.

**Step 3: Add the error code**

In `src/core/errors/error-code.ts`, insert after `OWNER_CANNOT_LEAVE`:

```ts
  OWNER_ROLE_IMMUTABLE: 'OWNER_ROLE_IMMUTABLE',
```

**Step 4: Add the domain exception**

Append to `src/core/errors/domain.error.ts`:

```ts
export class OwnerRoleImmutableException extends DomainException {
  readonly code = ErrorCode.OWNER_ROLE_IMMUTABLE;

  constructor(
    message = 'The group owner role cannot be changed',
    options?: AppErrorOptions,
  ) {
    super(message, options);
  }
}
```

**Step 5: Map it to 409**

In `src/core/errors/error-mapper.ts`, insert after the `OWNER_CANNOT_LEAVE` mapping:

```ts
  [ErrorCode.OWNER_ROLE_IMMUTABLE]: 409,
```

**Step 6: Run the test to verify it passes**

```bash
npx vitest run tests/unit/group-config-and-errors.test.ts
```

Expected: all tests pass.

**Step 7: Commit**

```bash
git add src/core/errors/error-code.ts src/core/errors/domain.error.ts \
  src/core/errors/error-mapper.ts tests/unit/group-config-and-errors.test.ts
git commit -m "feat(errors): add owner role immutable exception"
```

---

## Task 2: Add active-row role persistence

**Files:**

- Modify `src/modules/messages/logic/ports/chat-member.repository.ts`
- Modify `src/modules/messages/data/postgres-chat-member.repository.ts`
- Modify `tests/integration/messages/messaging-repositories.test.ts`

**Step 1: Write the failing repository test**

Append this test inside the existing `describe` in
`tests/integration/messages/messaging-repositories.test.ts`:

```ts
  it('sets only the role on active membership rows', async () => {
    const owner = await auth.createUser();
    const guest = await auth.createUser();
    const chat = await chats.createGroup(
      { type: 'group', title: 'Team', directKey: null, createdBy: owner.id },
      owner.id,
      [guest.id],
    );

    const before = await members.find(chat.id, guest.id);
    expect(before).not.toBeNull();
    if (!before) {
      throw new Error('Expected membership before role change');
    }

    const promoted = await members.setRole(chat.id, guest.id, 'admin');
    expect(promoted).toMatchObject({
      chatId: chat.id,
      userId: guest.id,
      role: 'admin',
      leftAt: null,
    });
    expect(promoted?.joinedAt).toEqual(before.joinedAt);
    expect(promoted?.lastReadMessageId).toBe(before.lastReadMessageId);
    expect(promoted?.lastReadAt).toEqual(before.lastReadAt);
    expect(promoted?.selfDestructPreset).toBe(before.selfDestructPreset);
    expect(promoted?.mutedAt).toEqual(before.mutedAt);
    expect(promoted?.mutedUntil).toEqual(before.mutedUntil);

    const demoted = await members.setRole(chat.id, guest.id, 'member');
    expect(demoted?.role).toBe('member');

    expect(await members.softLeave(chat.id, guest.id, new Date())).toBe(true);
    expect(await members.setRole(chat.id, guest.id, 'admin')).toBeNull();
  });
```

**Step 2: Run the test to verify it fails**

```bash
npx vitest run tests/integration/messages/messaging-repositories.test.ts
```

Expected: TypeScript failure because `members.setRole` is not declared.

**Step 3: Extend the port**

In `src/modules/messages/logic/ports/chat-member.repository.ts`, insert after `find`:

```ts
  /**
   * Changes the role of an active membership only. Returns null when no active
   * membership exists. No other membership field is modified.
   */
  setRole(
    chatId: string,
    userId: string,
    role: ChatMemberRole,
  ): Promise<ChatMemberRecord | null>;
```

**Step 4: Implement the repository method**

In `src/modules/messages/data/postgres-chat-member.repository.ts`, insert after `find`:

```ts
  async setRole(
    chatId: string,
    userId: string,
    role: ChatMemberRole,
  ): Promise<ChatMemberRecord | null> {
    try {
      const rows = await this.db
        .update(chatMembers)
        .set({ role })
        .where(
          and(
            eq(chatMembers.chatId, chatId),
            eq(chatMembers.userId, userId),
            isNull(chatMembers.leftAt),
          ),
        )
        .returning(chatMemberSelection);

      return rows[0] ? this.mapper.toRecord(rows[0]) : null;
    } catch (error) {
      throw new PersistenceException('Failed to set chat member role', { cause: error });
    }
  }
```

**Step 5: Run the test to verify it passes**

```bash
npx vitest run tests/integration/messages/messaging-repositories.test.ts
```

Expected: all tests pass.

**Step 6: Commit**

```bash
git add src/modules/messages/logic/ports/chat-member.repository.ts \
  src/modules/messages/data/postgres-chat-member.repository.ts \
  tests/integration/messages/messaging-repositories.test.ts
git commit -m "feat(groups): add active-row member role update"
```

---

## Task 3: Add the dedicated group permission service

**Files:**

- Modify `src/modules/messages/messages.types.ts`
- Create `src/modules/messages/logic/group-permission.service.ts`
- Create `tests/unit/group-permission.service.test.ts`

**Step 1: Add the DI symbol**

In `src/modules/messages/messages.types.ts`, insert after `MessagingPolicy`:

```ts
  GroupPermissionService: Symbol.for('Messages.GroupPermissionService'),
```

**Step 2: Write the failing unit test**

Create `tests/unit/group-permission.service.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { NotChatMemberException } from '@/core/errors/domain.error.js';
import { ForbiddenException } from '@/core/errors/http.error.js';
import {
  ChatMemberRecord,
  type ChatMemberRole,
} from '@/modules/messages/logic/entities/chat-member-record.js';
import { GroupPermissionService } from '@/modules/messages/logic/group-permission.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';

const CHAT = '00000000-0000-7000-8000-000000000010';
const OWNER = '00000000-0000-7000-8000-000000000001';
const ADMIN = '00000000-0000-7000-8000-000000000002';
const MEMBER = '00000000-0000-7000-8000-000000000003';
const OTHER_ADMIN = '00000000-0000-7000-8000-000000000004';
const OUTSIDER = '00000000-0000-7000-8000-000000000005';

function membership(
  userId: string,
  role: ChatMemberRole,
  leftAt: Date | null = null,
): ChatMemberRecord {
  return new ChatMemberRecord(CHAT, userId, role, new Date(), leftAt);
}

function setup(chatType: 'group' | 'direct' = 'group') {
  const chats = { findById: vi.fn(async () => ({ id: CHAT, type: chatType })) };
  const members = {
    find: vi.fn(async (_chatId: string, userId: string): Promise<ChatMemberRecord | null> => {
      switch (userId) {
        case OWNER:
          return membership(OWNER, 'owner');
        case ADMIN:
          return membership(ADMIN, 'admin');
        case OTHER_ADMIN:
          return membership(OTHER_ADMIN, 'admin');
        case MEMBER:
          return membership(MEMBER, 'member');
        default:
          return null;
      }
    }),
  };

  return {
    chats,
    members,
    service: new GroupPermissionService(
      chats as unknown as ChatRepository,
      members as unknown as ChatMemberRepository,
    ),
  };
}

describe('GroupPermissionService', () => {
  it('is a no-op outside group chats', async () => {
    const { members, service } = setup('direct');

    await expect(service.assertCanPost(CHAT, MEMBER)).resolves.toBeUndefined();
    await expect(service.assertCanModifyMessage(CHAT, MEMBER, OWNER)).resolves.toBeUndefined();
    await expect(service.assertCanDownload(CHAT, MEMBER)).resolves.toBeUndefined();
    expect(members.find).not.toHaveBeenCalled();
  });

  it('requires an active group membership for posts and downloads', async () => {
    const { members, service } = setup();

    await expect(service.assertCanPost(CHAT, MEMBER)).resolves.toBeUndefined();
    await expect(service.assertCanDownload(CHAT, ADMIN)).resolves.toBeUndefined();

    members.find.mockResolvedValueOnce(membership(MEMBER, 'member', new Date()));
    await expect(service.assertCanPost(CHAT, MEMBER)).rejects.toBeInstanceOf(
      NotChatMemberException,
    );

    members.find.mockResolvedValueOnce(null);
    await expect(service.assertCanDownload(CHAT, OUTSIDER)).rejects.toBeInstanceOf(
      NotChatMemberException,
    );
  });

  it('allows senders, admins on non-owner messages, and owners to modify', async () => {
    const { service } = setup();

    await expect(service.assertCanModifyMessage(CHAT, MEMBER, MEMBER)).resolves.toBeUndefined();
    await expect(service.assertCanModifyMessage(CHAT, ADMIN, MEMBER)).resolves.toBeUndefined();
    await expect(service.assertCanModifyMessage(CHAT, ADMIN, OTHER_ADMIN)).resolves.toBeUndefined();
    await expect(service.assertCanModifyMessage(CHAT, OWNER, MEMBER)).resolves.toBeUndefined();
    await expect(service.assertCanModifyMessage(CHAT, OWNER, ADMIN)).resolves.toBeUndefined();
  });

  it('rejects members on others messages and admins on owner messages', async () => {
    const { service } = setup();

    await expect(service.assertCanModifyMessage(CHAT, MEMBER, ADMIN)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.assertCanModifyMessage(CHAT, ADMIN, OWNER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
```

**Step 3: Run the test to verify it fails**

```bash
npx vitest run tests/unit/group-permission.service.test.ts
```

Expected: failure because `GroupPermissionService` does not exist.

**Step 4: Implement the service**

Create `src/modules/messages/logic/group-permission.service.ts`:

```ts
import { inject, injectable } from 'inversify';
import { NotChatMemberException } from '@/core/errors/domain.error.js';
import { ForbiddenException } from '@/core/errors/http.error.js';
import type { ChatMemberRole } from '@/modules/messages/logic/entities/chat-member-record.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

/**
 * Fixed role checks for group chats.
 *
 * Every method is intentionally a no-op outside groups so direct and secret
 * chat behavior remains owned by MessagingPolicy and MessageService.
 */
@injectable()
export class GroupPermissionService {
  constructor(
    @inject(MESSAGES_TYPES.ChatRepository) private readonly chats: ChatRepository,
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
  ) {}

  async assertCanPost(chatId: string, userId: string): Promise<void> {
    await this.requireActiveRole(chatId, userId);
  }

  async assertCanModifyMessage(
    chatId: string,
    userId: string,
    senderId: string,
  ): Promise<void> {
    const role = await this.requireActiveRole(chatId, userId);

    if (role === null) {
      return;
    }

    if (userId.toLowerCase() === senderId.toLowerCase() || role === 'owner') {
      return;
    }

    if (role !== 'admin') {
      throw new ForbiddenException('Only the sender may change a message');
    }

    const sender = await this.members.find(chatId, senderId);

    if (sender?.role === 'owner') {
      throw new ForbiddenException('Admins cannot change owner messages');
    }
  }

  async assertCanDownload(chatId: string, userId: string): Promise<void> {
    await this.requireActiveRole(chatId, userId);
  }

  /** Returns null outside groups; otherwise requires an active membership. */
  private async requireActiveRole(
    chatId: string,
    userId: string,
  ): Promise<ChatMemberRole | null> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type !== 'group') {
      return null;
    }

    const membership = await this.members.find(chatId, userId);

    if (!membership || membership.leftAt !== null) {
      throw new NotChatMemberException();
    }

    return membership.role;
  }
}
```

**Step 5: Run the test to verify it passes**

```bash
npx vitest run tests/unit/group-permission.service.test.ts
```

Expected: all tests pass.

**Step 6: Commit**

```bash
git add src/modules/messages/messages.types.ts \
  src/modules/messages/logic/group-permission.service.ts \
  tests/unit/group-permission.service.test.ts
git commit -m "feat(groups): add fixed group permission service"
```

---

## Task 4: Add owner-only promote and demote behavior

**Files:**

- Modify `src/modules/messages/logic/group.service.ts`
- Modify `tests/unit/group.service.test.ts`

**Step 1: Add failing unit tests**

In `tests/unit/group.service.test.ts`, extend the imports:

```ts
import {
  GroupFullException,
  OwnerCannotLeaveException,
  OwnerRoleImmutableException,
} from '@/core/errors/domain.error.js';
import {
  ChatMemberRecord,
  type ChatMemberRole,
} from '@/modules/messages/logic/entities/chat-member-record.js';
```

In `makeService`, add `setRole` to the `members` fake:

```ts
  const members = {
    find: vi.fn(),
    listByChat: vi.fn(),
    addMany: vi.fn(),
    softLeave: vi.fn(),
    setRole: vi.fn(),
  };
```

Append this helper after `chat()`:

```ts
function membership(
  userId: string,
  role: ChatMemberRole,
  leftAt: Date | null = null,
): ChatMemberRecord {
  return new ChatMemberRecord(
    '00000000-0000-7000-8000-000000000010',
    userId,
    role,
    new Date(),
    leftAt,
  );
}
```

Append these tests before the closing `});` of `describe('GroupService')`:

```ts
  it('promotes and demotes an active member idempotently', async () => {
    const { service, chats, members, users } = makeService();
    let targetRole: 'member' | 'admin' = 'member';

    chats.findById.mockResolvedValue(chat());
    members.find.mockImplementation(
      async (_chatId: string, userId: string): Promise<ChatMemberRecord | null> =>
        userId === OWNER ? membership(OWNER, 'owner') : membership(GUEST, targetRole),
    );
    members.setRole.mockImplementation(
      async (_chatId: string, userId: string, role: ChatMemberRole): Promise<ChatMemberRecord> => {
        targetRole = role as 'member' | 'admin';
        return membership(userId, targetRole);
      },
    );
    users.findSummaries.mockImplementation(async (ids: readonly string[]) =>
      ids.map((id) => ({ id, username: null, displayName: 'Guest', avatarKey: null })),
    );

    const promoted = await service.promoteAdmin(OWNER, chat().id, GUEST);
    expect(promoted.role).toBe('admin');
    expect(members.setRole).toHaveBeenCalledWith(chat().id, GUEST, 'admin');

    const repeatedPromote = await service.promoteAdmin(OWNER, chat().id, GUEST);
    expect(repeatedPromote.role).toBe('admin');
    expect(members.setRole).toHaveBeenCalledTimes(1);

    const demoted = await service.demoteAdmin(OWNER, chat().id, GUEST);
    expect(demoted.role).toBe('member');
    expect(members.setRole).toHaveBeenCalledWith(chat().id, GUEST, 'member');

    const repeatedDemote = await service.demoteAdmin(OWNER, chat().id, GUEST);
    expect(repeatedDemote.role).toBe('member');
    expect(members.setRole).toHaveBeenCalledTimes(2);
  });

  it('refuses role changes by non-owners and against the owner', async () => {
    const { service, chats, members } = makeService();

    chats.findById.mockResolvedValue(chat());
    members.find.mockResolvedValue(membership(OWNER, 'member'));
    await expect(service.promoteAdmin(GUEST, chat().id, GUEST)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(members.setRole).not.toHaveBeenCalled();

    members.find.mockResolvedValue(membership(OWNER, 'owner'));
    await expect(service.promoteAdmin(OWNER, chat().id, OWNER)).rejects.toBeInstanceOf(
      OwnerRoleImmutableException,
    );
    await expect(service.demoteAdmin(OWNER, chat().id, OWNER)).rejects.toBeInstanceOf(
      OwnerRoleImmutableException,
    );
    expect(members.setRole).not.toHaveBeenCalled();
  });

  it('maps missing, soft-left, and non-group role targets to 404', async () => {
    const { service, chats, members } = makeService();

    chats.findById.mockResolvedValue(chat());
    members.find
      .mockResolvedValueOnce(membership(OWNER, 'owner'))
      .mockResolvedValueOnce(null);
    await expect(service.promoteAdmin(OWNER, chat().id, GUEST)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    members.find.mockReset();
    members.find
      .mockResolvedValueOnce(membership(OWNER, 'owner'))
      .mockResolvedValueOnce(membership(GUEST, 'member', new Date()));
    await expect(service.promoteAdmin(OWNER, chat().id, GUEST)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    chats.findById.mockResolvedValue({ ...chat(), type: 'direct' });
    await expect(service.promoteAdmin(OWNER, chat().id, GUEST)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(members.setRole).not.toHaveBeenCalled();
  });

  it('maps a null setRole result to 404', async () => {
    const { service, chats, members } = makeService();

    chats.findById.mockResolvedValue(chat());
    members.find.mockImplementation(
      async (_chatId: string, userId: string): Promise<ChatMemberRecord | null> =>
        userId === OWNER ? membership(OWNER, 'owner') : membership(GUEST, 'member'),
    );
    members.setRole.mockResolvedValue(null);

    await expect(service.promoteAdmin(OWNER, chat().id, GUEST)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
```

**Step 2: Run the tests to verify they fail**

```bash
npx vitest run tests/unit/group.service.test.ts
```

Expected: failure because `promoteAdmin` and `demoteAdmin` do not exist.

**Step 3: Implement the service methods**

In `src/modules/messages/logic/group.service.ts`, change the domain import to:

```ts
import {
  GroupFullException,
  OwnerCannotLeaveException,
  OwnerRoleImmutableException,
  UserBlockedException,
} from '@/core/errors/domain.error.js';
```

Change the member-record import to:

```ts
import type {
  ChatMemberRecord,
  ChatMemberRole,
} from '@/modules/messages/logic/entities/chat-member-record.js';
```

Insert after `removeMember`:

```ts
  async promoteAdmin(
    ownerId: string,
    chatId: string,
    userId: string,
  ): Promise<GroupMemberView> {
    return this.changeRole(ownerId, chatId, userId, 'admin');
  }

  async demoteAdmin(
    ownerId: string,
    chatId: string,
    userId: string,
  ): Promise<GroupMemberView> {
    return this.changeRole(ownerId, chatId, userId, 'member');
  }
```

Insert before `requireGroup`:

```ts
  private async changeRole(
    ownerId: string,
    chatId: string,
    userId: string,
    role: Exclude<ChatMemberRole, 'owner'>,
  ): Promise<GroupMemberView> {
    await this.requireGroup(chatId);
    await this.requireOwner(chatId, ownerId);

    const target = await this.members.find(chatId, userId);

    if (!target || target.leftAt !== null) {
      throw new NotFoundException('Group member not found');
    }

    if (target.role === 'owner') {
      throw new OwnerRoleImmutableException();
    }

    const updated =
      target.role === role ? target : await this.members.setRole(chatId, userId, role);

    if (!updated) {
      throw new NotFoundException('Group member not found');
    }

    return this.toMemberView(updated);
  }

  private async toMemberView(membership: ChatMemberRecord): Promise<GroupMemberView> {
    const [view] = await this.toMemberViews([membership]);

    if (!view) {
      throw new NotFoundException('Group member not found');
    }

    return view;
  }
```

Do not add a role check in the repository. The service is the only owner-immutability guard, and
`GroupPermissionService` will handle message moderation separately.

**Step 4: Run the tests to verify they pass**

```bash
npx vitest run tests/unit/group.service.test.ts
```

Expected: all tests pass.

**Step 5: Commit**

```bash
git add src/modules/messages/logic/group.service.ts tests/unit/group.service.test.ts
git commit -m "feat(groups): add owner-only admin role changes"
```

---

## Task 5: Enforce the matrix in message and search services

**Files:**

- Modify `src/modules/messages/messages.container.ts`
- Modify `src/modules/messages/logic/message.service.ts`
- Modify `src/modules/messages/logic/search.service.ts`
- Modify `tests/unit/message-media.service.test.ts`
- Modify `tests/unit/search.service.test.ts`

**Step 1: Bind the new service**

In `src/modules/messages/messages.container.ts`, add the import:

```ts
import { GroupPermissionService } from '@/modules/messages/logic/group-permission.service.js';
```

Insert before the `MessageService` binding:

```ts
    this.bind<GroupPermissionService>(MESSAGES_TYPES.GroupPermissionService)
      .to(GroupPermissionService)
      .inSingletonScope();
```

**Step 2: Wire `MessageService`**

In `src/modules/messages/logic/message.service.ts`, add the import:

```ts
import type { GroupPermissionService } from '@/modules/messages/logic/group-permission.service.js';
```

Append this constructor parameter after `logger`:

```ts
    @inject(MESSAGES_TYPES.GroupPermissionService)
    private readonly permissions: GroupPermissionService,
```

Add `assertCanPost` immediately after each existing `policy.requireMember(chatId, userId)` call in
`send`, `sendMedia`, `sendMediaFromUpload`, and `forward`. For `forward`, add it after both source
and target `policy.requireMember` calls:

```ts
    await this.permissions.assertCanPost(chatId, userId);
```

Use `targetChatId` for the second forward call:

```ts
    await this.permissions.assertCanPost(targetChatId, userId);
```

In `list`, insert after `policy.assertChatUnblocked`:

```ts
    await this.permissions.assertCanDownload(chatId, userId);
```

In `edit` and `remove`, replace both occurrences of:

```ts
    this.assertSender(message, userId);
```

with:

```ts
    await this.assertCanModify(chatId, message, userId);
```

Insert this private helper immediately before `assertSender`:

```ts
  private async assertCanModify(
    chatId: string,
    message: MessageRecord,
    userId: string,
  ): Promise<void> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type === 'group') {
      await this.permissions.assertCanModifyMessage(chatId, userId, message.senderId);
      return;
    }

    this.assertSender(message, userId);
  }
```

**Step 3: Wire `SearchService`**

In `src/modules/messages/logic/search.service.ts`, add the import:

```ts
import type { GroupPermissionService } from '@/modules/messages/logic/group-permission.service.js';
```

Append this constructor parameter after `messages`:

```ts
    @inject(MESSAGES_TYPES.GroupPermissionService)
    private readonly permissions: GroupPermissionService,
```

Insert after `policy.assertChatUnblocked`:

```ts
    await this.permissions.assertCanDownload(chatId, userId);
```

**Step 4: Update and extend unit tests for `MessageService`**

In `tests/unit/message-media.service.test.ts`, change the Vitest import to include `vi`:

```ts
import { describe, expect, it, vi } from 'vitest';
```

Add this import:

```ts
import type { GroupPermissionService } from '@/modules/messages/logic/group-permission.service.js';
```

Change `setup` to accept groups and return permission spies:

```ts
function setup(chatType: 'direct' | 'secret' | 'group' = 'direct') {
```

Inside `messages`, add:

```ts
    listByChat: () => Promise.resolve([]),
```

After the `policy` fake, add:

```ts
  const permissions = {
    assertCanPost: vi.fn(async () => undefined),
    assertCanModifyMessage: vi.fn(async () => undefined),
    assertCanDownload: vi.fn(async () => undefined),
  };
```

Append this argument to the `new MessageService(...)` call after the logger fake:

```ts
    permissions as unknown as GroupPermissionService,
```

Change the return statement to:

```ts
  return { service, created, deleted, released, lookups, stores, permissions };
```

In the test `'attaches a ready owned object to a cloud chat'`, change the destructuring to include
`permissions` and append:

```ts
    expect(permissions.assertCanPost).toHaveBeenCalledWith('chat1', 'sender1');
```

In the test `'forwards media fields without an ownership check'`, change the destructuring to
include `permissions` and append:

```ts
    expect(permissions.assertCanPost).toHaveBeenCalledWith('chat1', 'sender1');
    expect(permissions.assertCanPost).toHaveBeenCalledWith('chat2', 'sender1');
```

In the test `'releases media after deleting the last known reference'`, change the destructuring to
include `permissions` and append:

```ts
    expect(permissions.assertCanModifyMessage).toHaveBeenCalledWith(
      'chat1',
      'sender1',
      'sender1',
    );
```

In the test `'still forbids non-sender deletion'`, change the destructuring to include
`permissions` and append:

```ts
    expect(permissions.assertCanModifyMessage).not.toHaveBeenCalled();
```

Append these tests before the final `});` of `describe('MessageService media behavior')`:

```ts
  it('delegates group message deletion to group permissions', async () => {
    const { service, deleted, permissions } = setup('group');

    await service.remove('sender1', 'chat1', 'msg1');

    expect(permissions.assertCanModifyMessage).toHaveBeenCalledWith(
      'chat1',
      'sender1',
      'sender1',
    );
    expect(deleted).toEqual(['msg1']);
  });

  it('checks group download permission when listing messages', async () => {
    const { service, permissions } = setup('group');

    await service.list('sender1', 'chat1', { limit: 30 });

    expect(permissions.assertCanDownload).toHaveBeenCalledWith('chat1', 'sender1');
  });
```

**Step 5: Update and extend unit tests for `SearchService`**

In `tests/unit/search.service.test.ts`, add imports:

```ts
import { ForbiddenException } from '@/core/errors/http.error.js';
import type { GroupPermissionService } from '@/modules/messages/logic/group-permission.service.js';
```

Change `makeService` to accept groups:

```ts
  function makeService(chatType: 'direct' | 'secret' | 'group' = 'direct') {
```

Add after `messages`:

```ts
    const permissions = { assertCanDownload: vi.fn(async () => undefined) };
```

Replace the `return` block in `makeService` with:

```ts
    return {
      policy,
      messages,
      permissions,
      service: new SearchService(
        policy as unknown as MessagingPolicy,
        chats as unknown as ChatRepository,
        messages as unknown as MessageRepository,
        permissions as unknown as GroupPermissionService,
      ),
    };
```

In the test `'does not query messages when the caller is not a member'`, change the destructuring
to `const { messages, permissions } = makeService();` and append this constructor argument:

```ts
      permissions as unknown as GroupPermissionService,
```

In the test `'checks membership then delegates the unchanged query'`, change the destructuring to
include `permissions` and append:

```ts
    expect(permissions.assertCanDownload).toHaveBeenCalledWith('chat-1', 'user-1');
```

Append this test before the final `});` of `describe('SearchService')`:

```ts
  it('does not query messages when group download permission rejects', async () => {
    const { messages, permissions, service } = makeService('group');
    permissions.assertCanDownload.mockRejectedValueOnce(new ForbiddenException());

    await expect(service.search('user-1', 'chat-1', query)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(messages.search).not.toHaveBeenCalled();
  });
```

**Step 6: Run the unit tests to verify they pass**

```bash
npx vitest run tests/unit/message-media.service.test.ts tests/unit/search.service.test.ts
```

Expected: all tests pass. If TypeScript complains about `ListMessagesQuery`, use
`{ limit: 30, beforeId: undefined }` in the list test.

**Step 7: Run the typecheck**

```bash
npm run typecheck
```

Expected: no errors.

**Step 8: Commit**

```bash
git add src/modules/messages/messages.container.ts \
  src/modules/messages/logic/message.service.ts \
  src/modules/messages/logic/search.service.ts \
  tests/unit/message-media.service.test.ts \
  tests/unit/search.service.test.ts
git commit -m "feat(messages): enforce group role permissions"
```

---

## Task 6: Add documented promote/demote HTTP routes

**Files:**

- Modify `src/modules/messages/web/group.controller.ts`
- Modify `src/modules/messages/web/dto/message.openapi.ts`
- Modify `src/modules/messages/web/routes/messages.router.ts`
- Create `tests/integration/messages/group-admin-permissions.test.ts`

**Step 1: Write the failing HTTP tests**

Create `tests/integration/messages/group-admin-permissions.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MediaFixture, type UploadTicketResponse } from '../../fixtures/media.fixture.js';
import { expectError, expectNoContent, expectSuccess } from '../../helpers/assertions.js';
import { TestApp } from '../../helpers/test-app.js';
import { type ApiUser, MessagingApiFixture } from './messaging-api.fixture.js';

interface MemberView {
  userId: string;
  role: 'member' | 'admin' | 'owner';
}

interface MessageView {
  id: string;
  media?: { mediaId: string; downloadUrl: string };
}

describe('Group admin permissions API', () => {
  let app: TestApp;
  let fixture: MessagingApiFixture;
  let media: MediaFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    fixture = new MessagingApiFixture(app);
    media = new MediaFixture(app);
  });

  afterAll(async () => {
    await media.cleanup();
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    fixture.auth.emails.clear();
    media.scanner.mode = 'clean';
  });

  async function users(count: number): Promise<ApiUser[]> {
    const created: ApiUser[] = [];

    for (let index = 0; index < count; index += 1) {
      created.push(await fixture.verifiedUser(`User${index}`));
    }

    return created;
  }

  function promote(headers: Record<string, string>, chatId: string, userId: string) {
    return app.request.post(`/api/chats/${chatId}/members/${userId}/admin`).set(headers);
  }

  function demote(headers: Record<string, string>, chatId: string, userId: string) {
    return app.request.delete(`/api/chats/${chatId}/members/${userId}/admin`).set(headers);
  }

  async function send(user: ApiUser, chatId: string, body: string): Promise<string> {
    const response = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(user.headers)
      .send({ body });

    return expectSuccess<MessageView>(response, 201).id;
  }

  function edit(user: ApiUser, chatId: string, messageId: string, body: string) {
    return app.request
      .patch(`/api/chats/${chatId}/messages/${messageId}`)
      .set(user.headers)
      .send({ body });
  }

  function remove(user: ApiUser, chatId: string, messageId: string) {
    return app.request.delete(`/api/chats/${chatId}/messages/${messageId}`).set(user.headers);
  }

  function listMessages(user: ApiUser, chatId: string) {
    return app.request.get(`/api/chats/${chatId}/messages`).set(user.headers);
  }

  async function readyPng(user: ApiUser): Promise<string> {
    const response = await app.request
      .post('/api/media/uploads')
      .set(user.headers)
      .send({ contentType: 'image/png', sizeBytes: 11 });
    const ticket = expectSuccess<UploadTicketResponse>(response, 201);

    media.track(ticket);
    await media.put(ticket, Buffer.from('clean-bytes'), 'image/png');
    expectSuccess(
      await app.request.post(`/api/media/${ticket.mediaId}/finalize`).set(user.headers),
      200,
    );

    return ticket.mediaId;
  }

  it('promotes and demotes admins idempotently', async () => {
    const [owner, guest] = await users(2);
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const promoted = expectSuccess<MemberView>(await promote(owner.headers, chatId, guest.id));
    expect(promoted).toMatchObject({ userId: guest.id, role: 'admin' });

    const repeatedPromote = expectSuccess<MemberView>(
      await promote(owner.headers, chatId, guest.id),
    );
    expect(repeatedPromote.role).toBe('admin');

    const members = await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers);
    expect(
      expectSuccess<MemberView[]>(members).find((member) => member.userId === guest.id)?.role,
    ).toBe('admin');

    const demoted = expectSuccess<MemberView>(await demote(owner.headers, chatId, guest.id));
    expect(demoted).toMatchObject({ userId: guest.id, role: 'member' });

    const repeatedDemote = expectSuccess<MemberView>(
      await demote(owner.headers, chatId, guest.id),
    );
    expect(repeatedDemote.role).toBe('member');
  });

  it('rejects non-owners, missing or left targets, and owner role changes', async () => {
    const [owner, guest, outsider] = await users(3);
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    expectError(await promote(guest.headers, chatId, outsider.id), 403, 'FORBIDDEN');
    expectError(await promote(owner.headers, chatId, outsider.id), 404, 'NOT_FOUND');
    expectError(
      await promote(owner.headers, chatId, owner.id.toUpperCase()),
      409,
      'OWNER_ROLE_IMMUTABLE',
    );
    expectError(
      await demote(owner.headers, chatId, owner.id),
      409,
      'OWNER_ROLE_IMMUTABLE',
    );

    expectNoContent(await app.request.post(`/api/chats/${chatId}/leave`).set(guest.headers));
    expectError(await promote(owner.headers, chatId, guest.id), 404, 'NOT_FOUND');
  });

  it('enforces the fixed moderation matrix in groups', async () => {
    const [owner, adminA, adminB, member] = await users(4);
    const chatId = await fixture.createGroup(owner.headers, 'Team', [
      adminA.id,
      adminB.id,
      member.id,
    ]);
    expectSuccess(await promote(owner.headers, chatId, adminA.id));
    expectSuccess(await promote(owner.headers, chatId, adminB.id));

    const memberMessage = await send(member, chatId, 'member message');
    const adminBMessage = await send(adminB, chatId, 'admin message');
    const ownerMessage = await send(owner, chatId, 'owner message');

    expectError(await edit(member, chatId, adminBMessage, 'no'), 403, 'FORBIDDEN');
    expectError(await remove(member, chatId, adminBMessage), 403, 'FORBIDDEN');

    expectSuccess<MessageView>(await edit(adminA, chatId, memberMessage, 'moderated'));
    expectNoContent(await remove(adminA, chatId, adminBMessage));

    expectError(await edit(adminA, chatId, ownerMessage, 'no'), 403, 'FORBIDDEN');
    expectError(await remove(adminA, chatId, ownerMessage), 403, 'FORBIDDEN');

    expectNoContent(await remove(owner, chatId, ownerMessage));
  });

  it('keeps direct chat edits and deletes sender-only', async () => {
    const [sender, recipient] = await users(2);
    const chatId = await fixture.openDirectChat(recipient.id, sender.headers);
    const messageId = await send(sender, chatId, 'private');

    expectError(await edit(recipient, chatId, messageId, 'no'), 403, 'FORBIDDEN');
    expectError(await remove(recipient, chatId, messageId), 403, 'FORBIDDEN');
  });

  it('issues signed media URLs to active group members only', async () => {
    const [owner, admin, member] = await users(3);
    const chatId = await fixture.createGroup(owner.headers, 'Team', [admin.id, member.id]);
    expectSuccess(await promote(owner.headers, chatId, admin.id));

    const mediaId = await readyPng(member);
    const sent = await app.request
      .post(`/api/chats/${chatId}/messages/media`)
      .set(member.headers)
      .send({ mediaId, kind: 'image' });
    expectSuccess<MessageView>(sent, 201);

    for (const viewer of [owner, admin, member]) {
      const page = expectSuccess<MessageView[]>(await listMessages(viewer, chatId));
      expect(page[0]?.media?.downloadUrl).toContain(mediaId);
    }

    expectNoContent(await app.request.post(`/api/chats/${chatId}/leave`).set(admin.headers));
    expectError(await listMessages(admin, chatId), 403, 'NOT_CHAT_MEMBER');
  });

  it('registers both role routes in the OpenAPI document', async () => {
    const response = await app.request.get('/api/openapi.json');
    expect(response.status).toBe(200);
    const paths = response.body.paths as Partial<
      Record<string, Partial<Record<'post' | 'delete', { operationId: string }>>>
    >;
    const path = '/api/chats/:chatId/members/:userId/admin';

    expect(paths[path]?.post?.operationId).toBe('chats.promoteAdmin');
    expect(paths[path]?.delete?.operationId).toBe('chats.demoteAdmin');
  });
});
```

**Step 2: Run the tests to verify they fail**

```bash
npx vitest run tests/integration/messages/group-admin-permissions.test.ts
```

Expected: 404 responses for both new routes and a missing OpenAPI path.

**Step 3: Add OpenAPI contracts**

In `src/modules/messages/web/dto/message.openapi.ts`, insert after
`groupMemberListResponse`:

```ts
const groupMemberResponse = successEnvelope(groupMemberSchema, 'GroupMemberResponse');
```

Insert after `addGroupMembers`:

```ts
  promoteAdmin: {
    operationId: 'chats.promoteAdmin',
    tags: ['Chats'],
    summary: 'Promote a group member to admin',
    description:
      'Owner only. Promotes an active member. Repeated promotion of an admin is idempotent. The owner role cannot be changed.',
    security: bearerSecurity,
    request: { params: memberParamsSchema },
    responses: {
      200: { description: 'The updated member', schema: groupMemberResponse },
      ...commonErrorResponses,
      409: conflictErrorResponse,
    },
  },
  demoteAdmin: {
    operationId: 'chats.demoteAdmin',
    tags: ['Chats'],
    summary: 'Demote a group admin to member',
    description:
      'Owner only. Demotes an active admin. Repeated demotion of a member is idempotent. The owner role cannot be changed.',
    security: bearerSecurity,
    request: { params: memberParamsSchema },
    responses: {
      200: { description: 'The updated member', schema: groupMemberResponse },
      ...commonErrorResponses,
      409: conflictErrorResponse,
    },
  },
```

The shared `ApiErrorBody` schema already derives its enum from `Object.values(ErrorCode)`, so
`OWNER_ROLE_IMMUTABLE` is documented automatically by the Task 1 code change.

**Step 4: Add controller handlers**

In `src/modules/messages/web/group.controller.ts`, insert after `addMembers`:

```ts
  promoteAdmin: RequestHandler = async (req, res) => {
    const { chatId, userId } = memberParamsSchema.parse(req.params);
    const member = await this.groups.promoteAdmin(this.requireUser(req).id, chatId, userId);
    this.response.ok(res, this.present(member));
  };

  demoteAdmin: RequestHandler = async (req, res) => {
    const { chatId, userId } = memberParamsSchema.parse(req.params);
    const member = await this.groups.demoteAdmin(this.requireUser(req).id, chatId, userId);
    this.response.ok(res, this.present(member));
  };
```

`memberParamsSchema` canonicalizes uppercase UUIDs, so owner targets reach `GroupService` in a
stable form; owner immutability is still determined by the stored role, not the input string.

**Step 5: Register the routes**

In `src/modules/messages/web/routes/messages.router.ts`, insert after the existing
`removeGroupMember` route:

```ts
    routes.post(
      '/:chatId/members/:userId/admin',
      messageContracts.promoteAdmin,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .promoteAdmin(req, res, next),
    );

    routes.delete(
      '/:chatId/members/:userId/admin',
      messageContracts.demoteAdmin,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .demoteAdmin(req, res, next),
    );
```

**Step 6: Run the HTTP tests to verify they pass**

```bash
npx vitest run tests/integration/messages/group-admin-permissions.test.ts
```

Expected: all tests pass. If the OpenAPI path uses braces instead of colons, inspect
`app.request.get('/api/openapi.json')` output and update only the test path string to match the
registry format; do not change route registration.

**Step 7: Run related integration suites**

```bash
npx vitest run tests/integration/messages/groups.test.ts \
  tests/integration/messages/message-api.test.ts \
  tests/integration/messages/search-api.test.ts \
  tests/integration/messages/media-messages.test.ts
```

Expected: all tests pass, confirming no regression in group CRUD, send/edit/delete, search, or media.

**Step 8: Commit**

```bash
git add src/modules/messages/web/group.controller.ts \
  src/modules/messages/web/dto/message.openapi.ts \
  src/modules/messages/web/routes/messages.router.ts \
  tests/integration/messages/group-admin-permissions.test.ts
git commit -m "feat(groups): add owner-only admin role routes"
```

---

## Task 7: Document the behavior and run full verification

**Files:**

- Modify `README.md`
- No source changes expected

**Step 1: Update the route table**

In `README.md`, insert after the `DELETE /api/chats/:chatId/members/:userId` row:

```md
| `POST`   | `/api/chats/:chatId/members/:userId/admin`     | Promote an active member to admin (owner only) |
| `DELETE` | `/api/chats/:chatId/members/:userId/admin`     | Demote an admin to member (owner only)         |
```

Change the edit/delete rows to:

```md
| `PATCH`  | `/api/chats/:chatId/messages/:messageId`         | Edit an owned message, or any non-owner group message as admin/owner |
| `DELETE` | `/api/chats/:chatId/messages/:messageId`         | Delete an owned message, or any non-owner group message as admin/owner |
```

**Step 2: Update the group behavior paragraph**

Append after the paragraph ending with “Membership changes do not change chat-list ordering.”:

```md
Group roles are fixed. Members may post, edit/delete their own messages, and receive signed URLs
for all group media. Admins may also edit/delete non-owner messages, including other admins'
messages, but may not change owner messages. The owner has full control and is the only role that
can manage admins or delete the group. `POST` and `DELETE .../admin` are owner-only and idempotent;
a missing or soft-left target returns `404`, a non-owner caller returns `403`, and changing the owner
returns `409 OWNER_ROLE_IMMUTABLE`. A removed admin keeps the admin role on the soft-left row; the
owner can demote before removal if re-promotion is unwanted. Direct and secret chats keep
sender-only edit/delete behavior.
```

**Step 3: Run the complete automated verification**

```bash
npm run typecheck
npm run lint
npm run build
npm run db:check
npx vitest run
npm run verify
```

Expected outcome:

- `npm run typecheck`, `npm run build`, `npm run db:check`, and `npx vitest run` pass.
- `npm run lint` and `npm run verify` may still fail only on the known pre-existing
  `tests/unit/is-prime.test.ts` lint errors and the known `self-destruct-timer.ts` warning.
  Report those failures; do not silently fix unrelated files.
- Do not start another Vitest process while this suite is running.

**Step 4: Live HTTP smoke**

If the local dependencies are not already running:

```bash
docker compose up -d postgres redis minio storage-init
npm run db:migrate
```

Start the API in a dedicated terminal:

```bash
MEDIA_BUCKET=local MEDIA_ACCESS_KEY_ID=local MEDIA_SECRET_ACCESS_KEY=local \
MEDIA_ENDPOINT=http://localhost:9000 \
MFA_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA npm run dev
```

In another terminal, verify boot, the new route registration, and the unauthenticated error path:

```bash
curl -fsS http://localhost:4000/health/live
curl -fsS http://localhost:4000/api/openapi.json | node -e \
  "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const p=JSON.parse(s).paths['/api/chats/:chatId/members/:userId/admin'];if(p?.post?.operationId!=='chats.promoteAdmin'||p?.delete?.operationId!=='chats.demoteAdmin')process.exit(1);console.log('admin role routes documented')})"
curl -s -o /dev/null -w '%{http_code}\n' \
  -X POST http://localhost:4000/api/chats/00000000-0000-7000-8000-000000000010/members/00000000-0000-7000-8000-000000000002/admin
```

Expected: health returns successfully, the OpenAPI check prints `admin role routes documented`, and
the unauthenticated role request prints `401`. The integration suite already exercised the
success, `403`, `404`, and `409` paths against the real Express app and database.

Stop the dev process with Ctrl-C. No temporary users are created by this smoke.

**Step 5: Commit documentation**

```bash
git add README.md
git commit -m "docs: document group admin roles and permissions"
```

**Step 6: Final local state check**

```bash
git status --short --branch
git log --oneline -9
```

Expected: tracked tree clean on local `main`, seven new implementation commits on top of
`c302dc6`, nothing pushed. `plan.md` may remain untracked/gitignored.

---

## Plan self-review

Before executing, confirm the plan still satisfies the spec:

- [x] Every spec goal has a task: error, persistence, permission service, service methods, HTTP,
      enforcement, tests, docs.
- [x] No migration, configuration, table, column, or module is introduced.
- [x] Direct and secret chat behavior is preserved by no-op group checks plus existing sender-only
      logic.
- [x] Owner uniqueness/immutability is enforced in `GroupService` and covered by unit/e2e tests.
- [x] Idempotence is implemented before `setRole`, so repeated calls do not write.
- [x] `setRole` is active-row-only and preserves all unrelated membership fields.
- [x] Promotion/demotion responses reuse the existing `GroupMemberView` and `ApiResponse.ok`.
- [x] New routes use `DocumentedRouter` and `memberParamsSchema` canonicalization.
- [x] `GroupPermissionService` is bound in the messages container and injected into both
      `MessageService` and `SearchService`.
- [x] Every code step names the exact file and test command; no TBDs or placeholders remain.
- [x] Review Focus maps to concrete unit, repository, integration, and smoke checks.
