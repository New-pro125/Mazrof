import { describe, expect, it } from 'vitest';
import { NotFoundException } from '@/core/errors/http.error.js';
import type { UserSummary } from '@/core/users/user-summary.reader.js';
import { MessageMentionRecord } from '@/modules/messages/logic/entities/message-mention-record.js';
import { MentionInboxPresenter } from '@/modules/messages/logic/mention-inbox.presenter.js';

const createdAt = new Date('2026-11-25T10:00:00Z');
const summaries: UserSummary[] = [
  { id: 'sender1', username: 'alice', displayName: 'Alice', avatarKey: null },
];

function mention(id: string, mentionedByUserId = 'sender1'): MessageMentionRecord {
  return new MessageMentionRecord(
    id,
    'chat1',
    `message-${id}`,
    mentionedByUserId,
    'user1',
    createdAt,
    null,
    null,
  );
}

describe('MentionInboxPresenter (M8)', () => {
  it('slices at the requested limit and returns the last visible mention as cursor', () => {
    const result = new MentionInboxPresenter().present(
      [mention('m1'), mention('m2'), mention('m3')],
      2,
      summaries,
    );

    expect(result).toEqual({
      items: [
        {
          id: 'm1',
          chatId: 'chat1',
          messageId: 'message-m1',
          createdAt: createdAt.toISOString(),
          readAt: null,
          mentionedBy: {
            userId: 'sender1',
            username: 'alice',
            displayName: 'Alice',
            avatarKey: null,
          },
        },
        {
          id: 'm2',
          chatId: 'chat1',
          messageId: 'message-m2',
          createdAt: createdAt.toISOString(),
          readAt: null,
          mentionedBy: {
            userId: 'sender1',
            username: 'alice',
            displayName: 'Alice',
            avatarKey: null,
          },
        },
      ],
      nextCursor: 'm2',
    });
  });

  it('returns no cursor when the fetched page is not over the limit', () => {
    const result = new MentionInboxPresenter().present([mention('m1')], 2, summaries);

    expect(result.items).toHaveLength(1);
    expect(result.nextCursor).toBeNull();
  });

  it('rejects a mention whose sender summary is missing', () => {
    expect(() =>
      new MentionInboxPresenter().present([mention('m1', 'missing')], 2, summaries),
    ).toThrow(NotFoundException);
  });
});
