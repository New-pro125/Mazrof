import type { InferSelectModel } from 'drizzle-orm';
import { groupInvites } from '@/core/database/schema/index.js';
import { ChatInviteRecord } from '@/modules/messages/logic/entities/chat-invite-record.js';

/** Explicit column selection for the `group_invites` table. */
export const chatInviteSelection = {
  chatId: groupInvites.chatId,
  tokenHash: groupInvites.tokenHash,
  tokenHint: groupInvites.tokenHint,
  createdById: groupInvites.createdBy,
  createdAt: groupInvites.createdAt,
  updatedAt: groupInvites.updatedAt,
} as const;

type GroupInviteTableRow = InferSelectModel<typeof groupInvites>;

/** The selection renames the `created_by` column to the record's `createdById`. */
export type ChatInviteRow = Omit<GroupInviteTableRow, 'createdBy'> & {
  createdById: GroupInviteTableRow['createdBy'];
};

export class ChatInviteMapper {
  toRecord(row: ChatInviteRow): ChatInviteRecord {
    return new ChatInviteRecord(
      row.chatId,
      row.tokenHash,
      row.tokenHint,
      row.createdById,
      row.createdAt,
      row.updatedAt,
    );
  }
}
