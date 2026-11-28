import type { ChatInviteRecord } from '@/modules/messages/logic/entities/chat-invite-record.js';

export interface ChatInviteUpsertInput {
  chatId: string;
  createdById: string;
  tokenHash: string;
  tokenHint: string;
}

export interface ChatInviteRepository {
  findByChatId(chatId: string): Promise<ChatInviteRecord | null>;

  findByTokenHash(tokenHash: string): Promise<ChatInviteRecord | null>;

  upsert(input: ChatInviteUpsertInput): Promise<ChatInviteRecord>;

  delete(chatId: string): Promise<boolean>;
}
