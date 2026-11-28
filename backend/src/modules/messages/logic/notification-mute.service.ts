import { inject, injectable } from 'inversify';
import type { NotificationMuteReader } from '@/core/notifications/notification-mute.reader.js';
import { MuteState } from '@/modules/messages/logic/entities/mute-state.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

/** Rechecks existing per-chat mute state at delivery time. */
@injectable()
export class NotificationMuteService implements NotificationMuteReader {
  constructor(
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
  ) {}

  async isMuted(userId: string, chatId: string, at: Date): Promise<boolean> {
    const member = await this.members.find(chatId, userId);

    return member ? MuteState.from(member, at).muted : false;
  }
}
