import { inject, injectable } from 'inversify';
import type { NotificationRecipientReader } from '@/core/notifications/notification-recipient.reader.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

/** Exposes active chat membership to the notifications module without leaking repositories. */
@injectable()
export class NotificationRecipientService implements NotificationRecipientReader {
  constructor(
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
  ) {}

  async listActiveUserIds(chatId: string): Promise<string[]> {
    const members = await this.members.listByChat(chatId);

    return members.filter((member) => member.leftAt === null).map((member) => member.userId);
  }
}
