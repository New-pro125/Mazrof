import { inject, injectable } from 'inversify';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';
import type { ChatView } from '@/modules/messages/logic/entities/chat-view.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

/** Owns channel creation and subscription. */
@injectable()
export class ChannelService {
  constructor(
    @inject(MESSAGES_TYPES.ChatRepository) private readonly chats: ChatRepository,
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
    @inject(MESSAGES_TYPES.MessagingPolicy) private readonly policy: MessagingPolicy,
    @inject(MESSAGES_TYPES.ChatService) private readonly chatService: ChatService,
  ) {}

  async createChannel(
    userId: string,
    title: string,
    description: string | null,
  ): Promise<ChatView> {
    const chat = await this.chats.createChannel(
      {
        type: 'channel',
        title,
        directKey: null,
        createdBy: userId.toLowerCase(),
        description,
      },
      userId.toLowerCase(),
    );

    return this.chatService.view(chat, userId);
  }

  async subscribe(userId: string, chatId: string): Promise<{ view: ChatView; created: boolean }> {
    const chat = await this.policy.requireChannel(chatId);
    await this.policy.assertChannelJoinable(chat, userId);
    await this.policy.assertChannelUnblocked(chat, userId);
    const added = await this.members.addOrReactivateSubscriber(chatId, userId.toLowerCase());

    return {
      view: await this.chatService.view(chat, userId),
      created: added !== null,
    };
  }
}
