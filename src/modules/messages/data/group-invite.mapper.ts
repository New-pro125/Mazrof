import type { InferSelectModel } from 'drizzle-orm';
import { groupInvites } from '@/core/database/schema/index.js';
import { GroupInviteRecord } from '@/modules/messages/logic/entities/group-invite-record.js';

/** Explicit column selection for the `group_invites` table. */
export const groupInviteSelection = {
  chatId: groupInvites.chatId,
  tokenHash: groupInvites.tokenHash,
  tokenHint: groupInvites.tokenHint,
  createdById: groupInvites.createdBy,
  createdAt: groupInvites.createdAt,
  updatedAt: groupInvites.updatedAt,
} as const;

type GroupInviteTableRow = InferSelectModel<typeof groupInvites>;

/** The selection renames the `created_by` column to the record's `createdById`. */
export type GroupInviteRow = Omit<GroupInviteTableRow, 'createdBy'> & {
  createdById: GroupInviteTableRow['createdBy'];
};

export class GroupInviteMapper {
  toRecord(row: GroupInviteRow): GroupInviteRecord {
    return new GroupInviteRecord(
      row.chatId,
      row.tokenHash,
      row.tokenHint,
      row.createdById,
      row.createdAt,
      row.updatedAt,
    );
  }
}
