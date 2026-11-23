import { inject, injectable } from 'inversify';
import {
  ChannelAdminRequiredException,
  NotChatMemberException,
} from '@/core/errors/domain.error.js';
import { ForbiddenException } from '@/core/errors/http.error.js';
import type { ChatMemberRole } from '@/modules/messages/logic/entities/chat-member-record.js';
import type { ChatType } from '@/modules/messages/logic/entities/chat-record.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

/** Fixed role checks for groups and channels; other chat types are no-ops. */
@injectable()
export class ChatPermissionService {
  constructor(
    @inject(MESSAGES_TYPES.ChatRepository) private readonly chats: ChatRepository,
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
  ) {}

  async assertCanPost(
    chatId: string,
    userId: string,
    replyToMessageId: string | null = null,
  ): Promise<void> {
    const active = await this.requireActiveRole(chatId, userId);

    if (active === null || active.type !== 'channel') {
      return;
    }

    if (replyToMessageId === null && active.role !== 'owner' && active.role !== 'admin') {
      throw new ChannelAdminRequiredException();
    }
  }

  async assertCanModifyMessage(
    chatId: string,
    userId: string,
    senderId: string,
    isComment = false,
  ): Promise<void> {
    const active = await this.requireActiveRole(chatId, userId);

    if (active === null) {
      return;
    }

    if (userId.toLowerCase() === senderId.toLowerCase() || active.role === 'owner') {
      return;
    }

    if (active.type === 'channel') {
      if (active.role === 'admin' && isComment) {
        return;
      }

      throw new ForbiddenException('Only the sender or owner may change a channel post');
    }

    if (active.role !== 'admin') {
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

  private async requireActiveRole(
    chatId: string,
    userId: string,
  ): Promise<{ role: ChatMemberRole; type: ChatType } | null> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type !== 'group' && chat?.type !== 'channel') {
      return null;
    }

    const membership = await this.members.find(chatId, userId);

    if (!membership || membership.leftAt !== null) {
      throw new NotChatMemberException();
    }

    return { role: membership.role, type: chat.type };
  }
}
