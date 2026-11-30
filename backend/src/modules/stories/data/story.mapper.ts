import type { InferSelectModel } from 'drizzle-orm';
import { stories, users } from '@/core/database/schema/index.js';
import type { StoryFeedGroup } from '@/modules/stories/logic/entities/story-feed-group.js';
import { StoryRecord } from '@/modules/stories/logic/entities/story-record.js';

/**
 * Explicit column selection for the `stories` table.
 */
export const storySelection = {
  id: stories.id,
  userId: stories.userId,
  caption: stories.caption,
  mediaKey: stories.mediaKey,
  expiresAt: stories.expiresAt,
  createdAt: stories.createdAt,
} as const;

export type StoryRow = Pick<InferSelectModel<typeof stories>, keyof typeof storySelection>;

/**
 * Explicit columns for one flat feed row: owner display fields plus one story.
 */
export const storyFeedSelection = {
  ownerId: users.id,
  ownerUsername: users.username,
  ownerDisplayName: users.displayName,
  ownerAvatarUrl: users.avatarKey,
  ...storySelection,
} as const;

export type StoryFeedRow = StoryRow & {
  ownerId: string;
  ownerUsername: string | null;
  ownerDisplayName: string | null;
  ownerAvatarUrl: string | null;
};

export class StoryMapper {
  toRecord(row: StoryRow): StoryRecord {
    return new StoryRecord(
      row.id,
      row.userId,
      row.caption,
      row.mediaKey,
      row.expiresAt,
      row.createdAt,
    );
  }

  /** Groups rows already sorted by owner activity and story creation time. */
  toFeedGroups(rows: StoryFeedRow[]): StoryFeedGroup[] {
    const groups: StoryFeedGroup[] = [];

    for (const row of rows) {
      let group = groups[groups.length - 1];

      if (!group || group.owner.id !== row.ownerId) {
        group = {
          owner: {
            id: row.ownerId,
            // Username is optional in the database; the feed contract exposes a
            // string, so accounts without one yield an empty handle.
            username: row.ownerUsername ?? '',
            displayName: row.ownerDisplayName,
            avatarUrl: row.ownerAvatarUrl,
          },
          stories: [],
        };
        groups.push(group);
      }

      group.stories.push(this.toRecord(row));
    }

    return groups;
  }
}
