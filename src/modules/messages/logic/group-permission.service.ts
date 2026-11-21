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

  async assertCanModifyMessage(chatId: string, userId: string, senderId: string): Promise<void> {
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
