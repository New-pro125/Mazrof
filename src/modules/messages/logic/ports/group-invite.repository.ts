import type { GroupInviteRecord } from '@/modules/messages/logic/entities/group-invite-record.js';

export interface GroupInviteUpsertInput {
  chatId: string;
  createdById: string;
  tokenHash: string;
  tokenHint: string;
}

export interface GroupInviteRepository {
  findByChatId(chatId: string): Promise<GroupInviteRecord | null>;

  findByTokenHash(tokenHash: string): Promise<GroupInviteRecord | null>;

  upsert(input: GroupInviteUpsertInput): Promise<GroupInviteRecord>;

  delete(chatId: string): Promise<boolean>;
}
