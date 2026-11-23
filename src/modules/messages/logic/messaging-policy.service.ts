import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { NotChatMemberException, UserBlockedException } from '@/core/errors/domain.error.js';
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

    return this.requireOwner(chat, userId, 'group');
  }

  async requireChannel(chatId: string): Promise<ChatRecord> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type !== 'channel') {
      throw new NotFoundException('Channel not found');
    }

    return chat;
  }

  async requireManagedChat(chatId: string): Promise<ChatRecord> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type !== 'group' && chat?.type !== 'channel') {
      throw new NotFoundException('Chat not found');
    }

    return chat;
  }

  async requireChannelOwner(chatId: string, userId: string): Promise<ChatRecord> {
    const chat = await this.requireChannel(chatId);

    return this.requireOwner(chat, userId, 'channel');
  }

  async requireManagedOwner(chatId: string, userId: string): Promise<ChatRecord> {
    const chat = await this.requireManagedChat(chatId);

    return this.requireOwner(chat, userId, 'chat');
  }

  async assertChannelJoinable(chat: ChatRecord, userId: string): Promise<void> {
    if (chat.visibility !== 'private') {
      return;
    }

    const membership = await this.members.find(chat.id, userId);

    if (!membership || membership.leftAt !== null) {
      throw new NotFoundException('Channel not found');
    }
  }

  async assertChannelUnblocked(chat: ChatRecord, userId: string): Promise<void> {
    if (chat.createdBy !== null) {
      await this.assertPairUnblocked(chat.createdBy, userId);
    }
  }

  async assertChatUnblocked(chatId: string, userId: string): Promise<void> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type === 'channel') {
      await this.assertChannelUnblocked(chat, userId);
      return;
    }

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

  private async requireOwner(chat: ChatRecord, userId: string, label: string): Promise<ChatRecord> {
    const membership = await this.members.find(chat.id, userId);

    if (!membership || membership.leftAt !== null || membership.role !== 'owner') {
      throw new ForbiddenException(`Only the ${label} owner may perform this action`);
    }

    return chat;
  }
}
