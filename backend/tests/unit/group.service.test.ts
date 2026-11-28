import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import {
  GroupFullException,
  OwnerCannotLeaveException,
  OwnerRoleImmutableException,
} from '@/core/errors/domain.error.js';
import { ForbiddenException, NotFoundException } from '@/core/errors/http.error.js';
import type { UserBlockReader } from '@/core/privacy/user-block.reader.js';
import type { UserSummaryReader } from '@/core/users/user-summary.reader.js';
import type { UsernameReader } from '@/core/users/username.reader.js';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';
import {
  ChatMemberRecord,
  type ChatMemberRole,
} from '@/modules/messages/logic/entities/chat-member-record.js';
import type { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import type { GroupMemberView } from '@/modules/messages/logic/entities/group-member-view.js';
import { GroupService as GroupServiceClass } from '@/modules/messages/logic/group.service.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';

const OWNER = '00000000-0000-7000-8000-000000000001';
const GUEST = '00000000-0000-7000-8000-000000000002';
const HEX_OWNER = 'aaaaaaaa-0000-7000-8000-000000000001';
const HEX_GUEST = 'bbbbbbbb-0000-7000-8000-000000000002';

function makeService(maxMembers = 3) {
  const chats = {
    createGroup: vi.fn(),
    findById: vi.fn(),
    setVisibility: vi.fn(),
    delete: vi.fn(),
  };
  const members = {
    find: vi.fn(),
    listByChat: vi.fn(),
    searchActiveMembers: vi.fn(),
    addMany: vi.fn(),
    softLeave: vi.fn(),
    setRole: vi.fn(),
  };
  const chatService = { view: vi.fn() };
  const policy = {
    requireMember: vi.fn(),
    requireGroup: vi.fn(async () => chat()),
    requireGroupOwner: vi.fn(async () => chat()),
    requireManagedChat: vi.fn(async () => chat()),
    requireManagedOwner: vi.fn(async () => chat()),
    assertPairUnblocked: vi.fn(),
  };
  const usernames = { findByUsername: vi.fn() };
  const users = { findSummaries: vi.fn() };
  const blocks = { isBlockedBetween: vi.fn() };

  const service = new GroupServiceClass(
    chats as unknown as ChatRepository,
    members as unknown as ChatMemberRepository,
    chatService as unknown as ChatService,
    policy as unknown as MessagingPolicy,
    { groups: { maxMembers } } as AppConfig,
    usernames as unknown as UsernameReader,
    users as unknown as UserSummaryReader,
    blocks as unknown as UserBlockReader,
  );

  return { service, chats, members, chatService, policy, usernames, users, blocks };
}

const chat = (): ChatRecord =>
  ({
    id: '00000000-0000-7000-8000-000000000010',
    type: 'group',
    title: 'Team',
    directKey: null,
    createdBy: OWNER,
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as ChatRecord;

const channel = (): ChatRecord =>
  ({
    id: '00000000-0000-7000-8000-000000000010',
    type: 'channel',
    title: 'News',
    directKey: null,
    createdBy: OWNER,
    createdAt: new Date(),
    updatedAt: new Date(),
    visibility: 'public',
    description: null,
  }) as ChatRecord;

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

describe('GroupService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves ids and @handles, deduplicates, and excludes the owner', async () => {
    const { service, chats, usernames, users, blocks, chatService } = makeService();
    users.findSummaries.mockResolvedValue([
      { id: GUEST, username: 'bobby', displayName: 'B', avatarKey: null },
    ]);
    usernames.findByUsername.mockResolvedValue(GUEST);
    blocks.isBlockedBetween.mockResolvedValue(false);
    chats.createGroup.mockResolvedValue(chat());
    chatService.view.mockResolvedValue({ id: chat().id });

    await service.createGroup(OWNER, 'Team', [GUEST, '@BOBBY', GUEST, OWNER]);

    expect(usernames.findByUsername).toHaveBeenCalledWith('bobby');
    expect(chats.createGroup).toHaveBeenCalledWith(
      { type: 'group', title: 'Team', directKey: null, createdBy: OWNER },
      OWNER,
      [GUEST],
    );
  });

  it('rejects unknown ids and handles together without creating a group', async () => {
    const { service, chats, users, usernames } = makeService();
    users.findSummaries.mockResolvedValue([]);
    usernames.findByUsername.mockResolvedValue(null);

    await expect(
      service.createGroup(OWNER, 'Team', ['00000000-0000-7000-8000-000000000099', '@nobody']),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: {
        invalidMembers: ['00000000-0000-7000-8000-000000000099', '@nobody'],
      },
    });
    expect(chats.createGroup).not.toHaveBeenCalled();
  });

  it('counts the owner toward the cap and rejects an over-cap creation', async () => {
    const { service, chats, users, usernames, blocks } = makeService(2);
    const another = '00000000-0000-7000-8000-000000000003';
    users.findSummaries.mockResolvedValue([
      { id: GUEST, username: null, displayName: 'B', avatarKey: null },
    ]);
    usernames.findByUsername.mockResolvedValue(another);
    blocks.isBlockedBetween.mockResolvedValue(false);

    await expect(service.createGroup(OWNER, 'Team', [GUEST, '@another'])).rejects.toBeInstanceOf(
      GroupFullException,
    );
    expect(chats.createGroup).not.toHaveBeenCalled();
  });

  it('rejects a candidate blocked with the owner', async () => {
    const { service, users, blocks, chats } = makeService();
    users.findSummaries.mockResolvedValue([
      { id: GUEST, username: 'bobby', displayName: 'B', avatarKey: null },
    ]);
    blocks.isBlockedBetween.mockResolvedValue(true);

    await expect(service.createGroup(OWNER, 'Team', [GUEST])).rejects.toThrow(
      'Messaging with this user is blocked',
    );
    expect(chats.createGroup).not.toHaveBeenCalled();
  });

  it('maps a full addMany result to GROUP_FULL without writing elsewhere', async () => {
    const { service, chats, members, users, policy } = makeService();
    chats.findById.mockResolvedValue(chat());
    policy.requireGroup.mockResolvedValue(chat());
    policy.requireGroupOwner.mockResolvedValue(chat());
    members.find.mockResolvedValue({ role: 'owner', leftAt: null });
    users.findSummaries.mockResolvedValue([
      { id: GUEST, username: 'bobby', displayName: 'B', avatarKey: null },
    ]);
    members.addMany.mockResolvedValue({ added: [], full: true });

    await expect(service.addMembers(OWNER, chat().id, [GUEST])).rejects.toBeInstanceOf(
      GroupFullException,
    );
    expect(members.softLeave).not.toHaveBeenCalled();
  });

  it('rejects non-owners and non-group chats', async () => {
    const { service, policy } = makeService();
    policy.requireGroupOwner.mockRejectedValue(new ForbiddenException());

    await expect(service.addMembers(GUEST, chat().id, [])).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    policy.requireManagedChat.mockRejectedValue(new NotFoundException());
    await expect(service.listMembers(OWNER, chat().id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses owner leave/removal and leaves other members softly', async () => {
    const { service, chats, members, policy } = makeService();
    chats.findById.mockResolvedValue(chat());
    policy.requireGroup.mockResolvedValue(chat());
    policy.requireGroupOwner.mockResolvedValue(chat());
    members.find.mockResolvedValue({ role: 'owner', leftAt: null });

    await expect(service.leave(chat().id, OWNER)).rejects.toBeInstanceOf(OwnerCannotLeaveException);
    await expect(service.removeMember(OWNER, chat().id, OWNER)).rejects.toBeInstanceOf(
      OwnerCannotLeaveException,
    );

    members.find.mockResolvedValue({ role: 'member', leftAt: null });
    await service.leave(chat().id, GUEST);
    expect(members.softLeave).toHaveBeenCalledWith(chat().id, GUEST, expect.any(Date));
  });

  it('refuses owner removal through a case-variant UUID', async () => {
    const { service, chats, members, policy } = makeService();
    chats.findById.mockResolvedValue(chat());
    policy.requireGroup.mockResolvedValue(chat());
    policy.requireGroupOwner.mockResolvedValue(chat());
    members.find.mockResolvedValue({ role: 'owner', leftAt: null });

    await expect(
      service.removeMember(HEX_OWNER, chat().id, HEX_OWNER.toUpperCase()),
    ).rejects.toBeInstanceOf(OwnerCannotLeaveException);
    expect(members.softLeave).not.toHaveBeenCalled();
  });

  it('canonicalizes uppercase UUID references before resolution and persistence', async () => {
    const { service, chats, users, blocks, chatService } = makeService();
    users.findSummaries.mockResolvedValue([
      { id: HEX_GUEST, username: null, displayName: 'B', avatarKey: null },
    ]);
    blocks.isBlockedBetween.mockResolvedValue(false);
    chats.createGroup.mockResolvedValue(chat());
    chatService.view.mockResolvedValue({ id: chat().id });

    await service.createGroup(HEX_OWNER, 'Team', [
      HEX_GUEST.toUpperCase(),
      HEX_OWNER.toUpperCase(),
    ]);

    expect(users.findSummaries).toHaveBeenCalledWith([HEX_GUEST]);
    expect(chats.createGroup).toHaveBeenCalledWith(
      { type: 'group', title: 'Team', directKey: null, createdBy: HEX_OWNER },
      HEX_OWNER,
      [HEX_GUEST],
    );
  });

  it('promotes and demotes an active member idempotently', async () => {
    const { service, chats, members, users, policy } = makeService();
    let targetRole: 'member' | 'admin' = 'member';

    chats.findById.mockResolvedValue(chat());
    policy.requireGroup.mockResolvedValue(chat());
    policy.requireGroupOwner.mockResolvedValue(chat());
    members.find.mockImplementation(
      async (_chatId: string, userId: string): Promise<ChatMemberRecord | null> =>
        userId === OWNER ? membership(OWNER, 'owner') : membership(GUEST, targetRole),
    );
    members.setRole.mockImplementation((_chatId: string, userId: string, role: ChatMemberRole) => {
      targetRole = role as 'member' | 'admin';
      return Promise.resolve(membership(userId, targetRole));
    });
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
    const { service, members, policy } = makeService();

    policy.requireManagedOwner.mockRejectedValueOnce(new ForbiddenException());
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
    const { service, members, policy } = makeService();

    policy.requireGroup.mockResolvedValue(chat());
    members.find.mockResolvedValueOnce(null);
    await expect(service.promoteAdmin(OWNER, chat().id, GUEST)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    members.find.mockReset();
    members.find.mockResolvedValueOnce(membership(GUEST, 'member', new Date()));
    await expect(service.promoteAdmin(OWNER, chat().id, GUEST)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    policy.requireManagedChat.mockRejectedValueOnce(new NotFoundException());
    await expect(service.promoteAdmin(OWNER, chat().id, GUEST)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(members.setRole).not.toHaveBeenCalled();
  });

  it('maps a null setRole result to 404', async () => {
    const { service, chats, members, policy } = makeService();

    chats.findById.mockResolvedValue(chat());
    policy.requireGroup.mockResolvedValue(chat());
    policy.requireGroupOwner.mockResolvedValue(chat());
    members.find.mockImplementation(
      async (_chatId: string, userId: string): Promise<ChatMemberRecord | null> =>
        userId === OWNER ? membership(OWNER, 'owner') : membership(GUEST, 'member'),
    );
    members.setRole.mockResolvedValue(null);

    await expect(service.promoteAdmin(OWNER, chat().id, GUEST)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('changes visibility only after the owner check', async () => {
    const { service, chats, policy, chatService } = makeService();
    const publicChat = { ...chat(), visibility: 'public' as const };
    policy.requireManagedOwner.mockResolvedValue(publicChat);
    chats.setVisibility.mockResolvedValue(publicChat);
    chatService.view.mockResolvedValue({ id: publicChat.id, visibility: 'public' });

    const view = await service.setVisibility(OWNER, publicChat.id, 'public');

    expect(policy.requireManagedOwner).toHaveBeenCalledWith(publicChat.id, OWNER);
    expect(chats.setVisibility).toHaveBeenCalledWith(publicChat.id, 'public');
    expect(view).toMatchObject({ id: publicChat.id, visibility: 'public' });
  });

  it('refuses a visibility change by a non-owner', async () => {
    const { service, chats, policy } = makeService();
    policy.requireManagedOwner.mockRejectedValue(new ForbiddenException());

    await expect(service.setVisibility(GUEST, chat().id, 'public')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(chats.setVisibility).not.toHaveBeenCalled();
  });

  it('demotes a channel admin back to subscriber', async () => {
    const { service, policy, members, users } = makeService();
    policy.requireManagedChat.mockResolvedValueOnce(channel());
    users.findSummaries.mockResolvedValue([
      { id: GUEST, username: null, displayName: 'Guest', avatarKey: null },
    ]);
    members.find.mockResolvedValueOnce(membership(GUEST, 'admin'));
    members.setRole.mockResolvedValueOnce(membership(GUEST, 'subscriber'));

    await expect(service.demoteAdmin(OWNER, channel().id, GUEST)).resolves.toMatchObject({
      userId: GUEST,
      role: 'subscriber',
    });
    expect(members.setRole).toHaveBeenCalledWith(channel().id, GUEST, 'subscriber');
  });

  it('searches through the repository and maps matches to member views', async () => {
    const { service, members, policy } = makeService();
    members.searchActiveMembers.mockResolvedValue([
      {
        userId: GUEST,
        username: 'alice',
        displayName: 'Alice Smith',
        avatarKey: null,
        role: 'member',
        joinedAt: new Date('2026-01-02T00:00:00Z'),
      },
      {
        userId: HEX_GUEST,
        username: null,
        displayName: 'Bob Jones',
        avatarKey: 'avatar-key',
        role: 'subscriber',
        joinedAt: new Date('2026-01-01T00:00:00Z'),
      },
    ]);

    const result = await service.searchMembers(OWNER, chat().id, 'ALICE', 30);

    expect(result).toMatchObject([
      {
        userId: GUEST,
        username: 'alice',
        displayName: 'Alice Smith',
        avatarKey: null,
        role: 'member',
        joinedAt: new Date('2026-01-02T00:00:00Z'),
      },
      {
        userId: HEX_GUEST,
        username: null,
        displayName: 'Bob Jones',
        avatarKey: 'avatar-key',
        role: 'subscriber',
        joinedAt: new Date('2026-01-01T00:00:00Z'),
      },
    ]);
    expect(members.searchActiveMembers).toHaveBeenCalledWith(chat().id, 'ALICE', 30);
    expect(policy.requireManagedChat).toHaveBeenCalledWith(chat().id);
    expect(policy.requireMember).toHaveBeenCalledWith(chat().id, OWNER);
  });

  it('keeps repository order and limit without re-filtering or bulk-loading members', async () => {
    const { service, members, users } = makeService();
    members.searchActiveMembers.mockResolvedValue([
      {
        userId: OWNER,
        username: null,
        displayName: 'Alpha',
        avatarKey: null,
        role: 'owner',
        joinedAt: new Date('2026-01-01T00:00:00Z'),
      },
      {
        userId: GUEST,
        username: 'beta',
        displayName: 'Beta',
        avatarKey: null,
        role: 'member',
        joinedAt: new Date('2026-01-02T00:00:00Z'),
      },
    ]);

    const result = await service.searchMembers(OWNER, chat().id, 'a', 2);

    expect(result.map((member: GroupMemberView) => member.userId)).toEqual([OWNER, GUEST]);
    expect(members.searchActiveMembers).toHaveBeenCalledWith(chat().id, 'a', 2);
    expect(members.listByChat).not.toHaveBeenCalled();
    expect(users.findSummaries).not.toHaveBeenCalled();
  });
});
