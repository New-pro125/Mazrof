import { injectable } from 'inversify';
import { NotFoundException } from '@/core/errors/http.error.js';
import type { UserSummary } from '@/core/users/user-summary.reader.js';
import type { MessageMentionRecord } from '@/modules/messages/logic/entities/message-mention-record.js';

/** The JSON shape of one mention inbox row. */
export interface MentionInboxItem {
  readonly id: string;
  readonly chatId: string;
  readonly messageId: string;
  readonly createdAt: string;
  readonly readAt: string | null;
  readonly mentionedBy: {
    readonly userId: string;
    readonly username: string | null;
    readonly displayName: string;
    readonly avatarKey: string | null;
  };
}

/** Pure slicing and presentation of a mention inbox page. */
@injectable()
export class MentionInboxPresenter {
  present(
    rows: readonly MessageMentionRecord[],
    limit: number,
    summaries: readonly UserSummary[],
  ): { items: MentionInboxItem[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const summariesById = new Map(summaries.map((summary) => [summary.id, summary]));

    const items = page.map((row) => {
      const summary = summariesById.get(row.mentionedByUserId);

      if (!summary) {
        throw new NotFoundException('Mention sender not found');
      }

      return {
        id: row.id,
        chatId: row.chatId,
        messageId: row.messageId,
        createdAt: row.createdAt.toISOString(),
        readAt: row.readAt?.toISOString() ?? null,
        mentionedBy: {
          userId: summary.id,
          username: summary.username,
          displayName: summary.displayName,
          avatarKey: summary.avatarKey,
        },
      };
    });

    return { items, nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null };
  }
}
