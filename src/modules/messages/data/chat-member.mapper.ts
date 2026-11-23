import type { InferSelectModel } from 'drizzle-orm';
import { chatMembers, users } from '@/core/database/schema/index.js';
import {
  ChatMemberRecord,
  type ChatMemberRole,
} from '@/modules/messages/logic/entities/chat-member-record.js';
import { ChatMemberSearchResult } from '@/modules/messages/logic/entities/chat-member-search-result.js';
import type { SelfDestructPreset } from '@/modules/messages/logic/entities/self-destruct-preset.js';

/** Explicit column selection for the `chat_members` table. */
export const chatMemberSelection = {
  chatId: chatMembers.chatId,
  userId: chatMembers.userId,
  role: chatMembers.role,
  joinedAt: chatMembers.joinedAt,
  leftAt: chatMembers.leftAt,
  lastReadMessageId: chatMembers.lastReadMessageId,
  lastReadAt: chatMembers.lastReadAt,
  selfDestructPreset: chatMembers.selfDestructPreset,
  mutedAt: chatMembers.mutedAt,
  mutedUntil: chatMembers.mutedUntil,
} as const;

export type ChatMemberRow = Pick<
  InferSelectModel<typeof chatMembers>,
  keyof typeof chatMemberSelection
>;

/** Explicit columns for the membership/user join used by member search. */
export const chatMemberSearchSelection = {
  userId: chatMembers.userId,
  username: users.username,
  displayName: users.displayName,
  avatarKey: users.avatarKey,
  role: chatMembers.role,
  joinedAt: chatMembers.joinedAt,
} as const;

export type ChatMemberSearchRow = {
  userId: string;
  username: string | null;
  displayName: string;
  avatarKey: string | null;
  role: string;
  joinedAt: Date;
};

export class ChatMemberMapper {
  toSearchResult(row: ChatMemberSearchRow): ChatMemberSearchResult {
    return new ChatMemberSearchResult(
      row.userId,
      row.username,
      row.displayName,
      row.avatarKey,
      row.role as ChatMemberRole,
      row.joinedAt,
    );
  }

  toRecord(row: ChatMemberRow): ChatMemberRecord {
    return new ChatMemberRecord(
      row.chatId,
      row.userId,
      row.role as ChatMemberRole,
      row.joinedAt,
      row.leftAt,
      row.lastReadMessageId,
      row.lastReadAt,
      row.selfDestructPreset as SelfDestructPreset | null,
      row.mutedAt,
      row.mutedUntil,
    );
  }
}
