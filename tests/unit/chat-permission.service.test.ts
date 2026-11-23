import { describe, expect, it, vi } from 'vitest';
import {
  ChannelAdminRequiredException,
  NotChatMemberException,
} from '@/core/errors/domain.error.js';
import { ForbiddenException } from '@/core/errors/http.error.js';
import { ChatPermissionService } from '@/modules/messages/logic/chat-permission.service.js';
import {
  ChatMemberRecord,
  type ChatMemberRole,
} from '@/modules/messages/logic/entities/chat-member-record.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';

const CHAT = '00000000-0000-7000-8000-000000000010';
const OWNER = '00000000-0000-7000-8000-000000000001';
const ADMIN = '00000000-0000-7000-8000-000000000002';
const MEMBER = '00000000-0000-7000-8000-000000000003';
const SUBSCRIBER = '00000000-0000-7000-8000-000000000006';
const OTHER_ADMIN = '00000000-0000-7000-8000-000000000004';
const OUTSIDER = '00000000-0000-7000-8000-000000000005';

function membership(
  userId: string,
  role: ChatMemberRole,
  leftAt: Date | null = null,
): ChatMemberRecord {
  return new ChatMemberRecord(CHAT, userId, role, new Date(), leftAt);
}

function setup(chatType: 'group' | 'direct' | 'channel' = 'group') {
  const chats = {
    findById: vi.fn(async () => ({
      id: CHAT,
      type: chatType,
      visibility: chatType === 'channel' ? 'public' : 'private',
    })),
  };
  const members = {
    find: vi.fn((_chatId: string, userId: string) => {
      switch (userId) {
        case OWNER:
          return Promise.resolve(membership(OWNER, 'owner'));
        case ADMIN:
          return Promise.resolve(membership(ADMIN, 'admin'));
        case OTHER_ADMIN:
          return Promise.resolve(membership(OTHER_ADMIN, 'admin'));
        case MEMBER:
          return Promise.resolve(membership(MEMBER, 'member'));
        case SUBSCRIBER:
          return Promise.resolve(membership(SUBSCRIBER, 'subscriber'));
        default:
          return Promise.resolve(null);
      }
    }),
  };

  return {
    chats,
    members,
    service: new ChatPermissionService(
      chats as unknown as ChatRepository,
      members as unknown as ChatMemberRepository,
    ),
  };
}

describe('ChatPermissionService group rules', () => {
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

describe('ChatPermissionService channel rules', () => {
  it('requires an active subscription and admin role for parentless posts', async () => {
    const { chats, members, service } = setup('channel');

    await expect(service.assertCanPost(CHAT, OWNER)).resolves.toBeUndefined();
    await expect(service.assertCanPost(CHAT, ADMIN)).resolves.toBeUndefined();
    await expect(service.assertCanPost(CHAT, SUBSCRIBER, 'parent')).resolves.toBeUndefined();
    await expect(service.assertCanPost(CHAT, SUBSCRIBER)).rejects.toBeInstanceOf(
      ChannelAdminRequiredException,
    );

    members.find.mockResolvedValueOnce(membership(SUBSCRIBER, 'subscriber', new Date()));
    await expect(service.assertCanPost(CHAT, SUBSCRIBER, 'parent')).rejects.toBeInstanceOf(
      NotChatMemberException,
    );
    expect(chats.findById).toHaveBeenCalled();
  });

  it('lets authors, owners, and admins moderate comments but not admin posts', async () => {
    const { service } = setup('channel');

    await expect(
      service.assertCanModifyMessage(CHAT, SUBSCRIBER, SUBSCRIBER, true),
    ).resolves.toBeUndefined();
    await expect(
      service.assertCanModifyMessage(CHAT, OWNER, ADMIN, false),
    ).resolves.toBeUndefined();
    await expect(
      service.assertCanModifyMessage(CHAT, ADMIN, SUBSCRIBER, true),
    ).resolves.toBeUndefined();
    await expect(
      service.assertCanModifyMessage(CHAT, ADMIN, SUBSCRIBER, false),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.assertCanModifyMessage(CHAT, SUBSCRIBER, ADMIN, true),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires an active subscription for downloads', async () => {
    const { members, service } = setup('channel');

    await expect(service.assertCanDownload(CHAT, SUBSCRIBER)).resolves.toBeUndefined();
    members.find.mockResolvedValueOnce(null);
    await expect(service.assertCanDownload(CHAT, OUTSIDER)).rejects.toBeInstanceOf(
      NotChatMemberException,
    );
  });
});
