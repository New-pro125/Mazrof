import { injectable } from 'inversify';
import type { ChatView } from '@/modules/messages/logic/entities/chat-view.js';

/** Maps a ChatView to the public JSON shape shared by chat and group endpoints. */
@injectable()
export class ChatViewPresenter {
  present(chat: ChatView) {
    return {
      id: chat.id,
      type: chat.type,
      title: chat.title,
      visibility: chat.type === 'group' || chat.type === 'channel' ? chat.visibility : null,
      description: chat.type === 'channel' ? chat.description : null,
      unreadCount: chat.unreadCount,
      selfDestructPreset: chat.selfDestructPreset,
      muted: chat.muted,
      muteExpiresAt: chat.muteExpiresAt?.toISOString() ?? null,
      participants: chat.participants.map((participant) => ({
        userId: participant.id,
        username: participant.username,
        displayName: participant.displayName,
        avatarKey: participant.avatarKey,
      })),
      createdAt: chat.createdAt.toISOString(),
      updatedAt: chat.updatedAt.toISOString(),
    };
  }
}
