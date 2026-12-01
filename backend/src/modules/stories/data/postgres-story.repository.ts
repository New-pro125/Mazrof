import { and, asc, desc, eq, gt, or, sql } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { stories, userPrivacySettings, users } from '@/core/database/schema/index.js';
import { PersistenceException } from '@/core/errors/repository.error.js';
import {
  StoryMapper,
  storyFeedSelection,
  storySelection,
} from '@/modules/stories/data/story.mapper.js';
import type { StoryFeedGroup } from '@/modules/stories/logic/entities/story-feed-group.js';
import type { StoryRecord } from '@/modules/stories/logic/entities/story-record.js';
import type {
  CreateStoryInput,
  StoryRepository,
} from '@/modules/stories/logic/ports/story.repository.js';

/**
 * PostgreSQL persistence for stories.
 *
 * Reads filter on `expires_at > now()` so expired rows are invisible without a
 * background cleanup job; deletes are scoped to the owner so a caller can never
 * remove someone else's story.
 */
@injectable()
export class PostgresStoryRepository implements StoryRepository {
  private readonly mapper = new StoryMapper();

  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async create(userId: string, input: CreateStoryInput, expiresAt: Date): Promise<StoryRecord> {
    try {
      const rows = await this.db
        .insert(stories)
        .values({
          userId,
          caption: input.caption,
          mediaKey: input.mediaKey,
          expiresAt,
        })
        .returning(storySelection);

      const row = rows[0];

      if (!row) {
        throw new PersistenceException('PostgreSQL did not return the created story');
      }

      return this.mapper.toRecord(row);
    } catch (error) {
      if (error instanceof PersistenceException) {
        throw error;
      }

      throw new PersistenceException('Failed to create story', { cause: error });
    }
  }

  async listActiveByUser(userId: string): Promise<StoryRecord[]> {
    try {
      const rows = await this.db
        .select(storySelection)
        .from(stories)
        .where(and(eq(stories.userId, userId), gt(stories.expiresAt, new Date())))
        .orderBy(desc(stories.createdAt), desc(stories.id));

      return rows.map((row) => this.mapper.toRecord(row));
    } catch (error) {
      throw new PersistenceException('Failed to list stories', { cause: error });
    }
  }

  async listActiveFeedForViewer(viewerId: string): Promise<StoryFeedGroup[]> {
    const now = new Date();
    // A missing privacy row means the account never changed its defaults, so
    // it stays visible under the column default just like PrivacyService does.
    const visibility = sql<string>`coalesce(${userPrivacySettings.storiesVisibility}, 'everyone')`;

    const activeOwners = this.db
      .select({
        ownerId: stories.userId,
        lastActivityAt: sql<Date>`max(${stories.createdAt})`.as('last_activity_at'),
      })
      .from(stories)
      .where(gt(stories.expiresAt, now))
      .groupBy(stories.userId)
      .as('active_story_owners');

    try {
      const rows = await this.db
        .select(storyFeedSelection)
        .from(activeOwners)
        .innerJoin(users, eq(users.id, activeOwners.ownerId))
        .leftJoin(userPrivacySettings, eq(userPrivacySettings.userId, users.id))
        .innerJoin(stories, eq(stories.userId, activeOwners.ownerId))
        .where(
          and(gt(stories.expiresAt, now), or(eq(users.id, viewerId), eq(visibility, 'everyone'))),
        )
        .orderBy(
          desc(activeOwners.lastActivityAt),
          desc(activeOwners.ownerId),
          desc(stories.createdAt),
          desc(stories.id),
        );

      return this.mapper.toFeedGroups(rows);
    } catch (error) {
      throw new PersistenceException('Failed to list story feed', { cause: error });
    }
  }

  async deleteOwned(id: string, userId: string): Promise<boolean> {
    try {
      const rows = await this.db
        .delete(stories)
        .where(and(eq(stories.id, id), eq(stories.userId, userId)))
        .returning({ id: stories.id });

      return rows.length > 0;
    } catch (error) {
      throw new PersistenceException('Failed to delete story', { cause: error });
    }
  }
}
