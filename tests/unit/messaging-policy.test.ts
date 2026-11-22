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
