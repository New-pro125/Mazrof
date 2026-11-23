import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, NotFoundException } from '@/core/errors/http.error.js';
import { ChatMemberRecord } from '@/modules/messages/logic/entities/chat-member-record.js';
import { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';

const CHAT_ID = '00000000-0000-7000-8000-000000000010';
const OWNER = '00000000-0000-7000-8000-000000000001';
const ADMIN = '00000000-0000-7000-8000-000000000002';
const MEMBER = '00000000-0000-7000-8000-000000000003';

function chat(
  type: 'group' | 'direct' | 'channel' = 'group',
  visibility: 'public' | 'private' = type === 'channel' ? 'public' : 'private',
): ChatRecord {
  return new ChatRecord(
    CHAT_ID,
    type,
    type === 'direct' ? null : 'Team',
    null,
    OWNER,
    new Date(),
    new Date(),
    visibility,
    type === 'channel' ? 'Daily' : null,
  );
}

function membership(
  userId: string,
  role: 'owner' | 'admin' | 'member',
  leftAt: Date | null = null,
) {
  return new ChatMemberRecord(CHAT_ID, userId, role, new Date(), leftAt);
}

function setup() {
  const chats = { findById: vi.fn(async (): Promise<ChatRecord | null> => chat()) };
  const members = {
    find: vi.fn((_chatId: string, userId: string): Promise<ChatMemberRecord> => {
      if (userId === OWNER) {
        return Promise.resolve(membership(OWNER, 'owner'));
      }
      if (userId === ADMIN) {
        return Promise.resolve(membership(ADMIN, 'admin'));
      }
      return Promise.resolve(membership(MEMBER, 'member'));
    }),
    listByChat: vi.fn(async () => [
      membership(OWNER, 'owner'),
      membership(ADMIN, 'admin'),
      membership(MEMBER, 'member'),
    ]),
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

describe('MessagingPolicy channel ownership and blocking', () => {
  it('accepts only channels and channel owners', async () => {
    const { chats, policy } = setup();

    await expect(policy.requireChannel(CHAT_ID)).rejects.toBeInstanceOf(NotFoundException);
    chats.findById.mockResolvedValue(chat('channel'));
    await expect(policy.requireChannel(CHAT_ID)).resolves.toMatchObject({ id: CHAT_ID });
    await expect(policy.requireChannelOwner(CHAT_ID, OWNER)).resolves.toMatchObject({
      id: CHAT_ID,
    });
    await expect(policy.requireChannelOwner(CHAT_ID, MEMBER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('accepts groups and channels for managed-chat operations', async () => {
    const { chats, policy } = setup();

    await expect(policy.requireManagedChat(CHAT_ID)).resolves.toMatchObject({ type: 'group' });
    await expect(policy.requireManagedOwner(CHAT_ID, OWNER)).resolves.toMatchObject({
      id: CHAT_ID,
    });
    await expect(policy.requireManagedOwner(CHAT_ID, ADMIN)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    chats.findById.mockResolvedValueOnce(chat('channel'));
    await expect(policy.requireManagedChat(CHAT_ID)).resolves.toMatchObject({ type: 'channel' });
    chats.findById.mockResolvedValueOnce(chat('direct'));
    await expect(policy.requireManagedChat(CHAT_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('checks only the owner pair for channel block checks', async () => {
    const { blocks, members, policy } = setup();

    await expect(policy.assertChannelUnblocked(chat('channel'), MEMBER)).resolves.toBeUndefined();
    expect(blocks.isBlockedBetween).toHaveBeenCalledTimes(1);
    expect(blocks.isBlockedBetween).toHaveBeenCalledWith(OWNER, MEMBER);
    expect(members.listByChat).not.toHaveBeenCalled();

    blocks.isBlockedBetween.mockResolvedValueOnce(true);
    await expect(policy.assertChannelUnblocked(chat('channel'), MEMBER)).rejects.toMatchObject({
      code: 'USER_BLOCKED',
    });
  });

  it('delegates channel block checks from assertChatUnblocked without fan-out', async () => {
    const { blocks, chats, members, policy } = setup();
    chats.findById.mockResolvedValue(chat('channel'));

    await expect(policy.assertChatUnblocked(CHAT_ID, MEMBER)).resolves.toBeUndefined();
    expect(members.listByChat).not.toHaveBeenCalled();
    expect(blocks.isBlockedBetween).toHaveBeenCalledTimes(1);
    expect(blocks.isBlockedBetween).toHaveBeenCalledWith(OWNER, MEMBER);
  });
});

describe('MessagingPolicy channel joining', () => {
  it('allows public channels without a membership lookup', async () => {
    const { members, policy } = setup();

    await expect(policy.assertChannelJoinable(chat('channel'), MEMBER)).resolves.toBeUndefined();
    expect(members.find).not.toHaveBeenCalled();
  });

  it('allows private channels for an active member', async () => {
    const { members, policy } = setup();

    await expect(
      policy.assertChannelJoinable(chat('channel', 'private'), MEMBER),
    ).resolves.toBeUndefined();
    expect(members.find).toHaveBeenCalledWith(CHAT_ID, MEMBER);
  });

  it('hides private channels from missing and soft-left members', async () => {
    const { members, policy } = setup();
    members.find.mockResolvedValueOnce(null as never);

    await expect(
      policy.assertChannelJoinable(chat('channel', 'private'), MEMBER),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Channel not found' });

    members.find.mockResolvedValueOnce(membership(MEMBER, 'member', new Date()));
    await expect(
      policy.assertChannelJoinable(chat('channel', 'private'), MEMBER),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Channel not found' });
  });
});
