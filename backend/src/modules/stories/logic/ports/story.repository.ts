import type { StoryFeedGroup } from '@/modules/stories/logic/entities/story-feed-group.js';
import type { StoryRecord } from '@/modules/stories/logic/entities/story-record.js';

/**
 * Input accepted when creating a story. The service computes `expiresAt` from
 * configuration, so callers never supply it.
 */
export interface CreateStoryInput {
  caption: string | null;
  mediaKey: string | null;
}

export interface StoryRepository {
  create(userId: string, input: CreateStoryInput, expiresAt: Date): Promise<StoryRecord>;

  /** Active stories (not yet expired) for one owner, newest first. */
  listActiveByUser(userId: string): Promise<StoryRecord[]>;

  /**
   * Active stories grouped by owner for a viewer feed.
   *
   * Owners are most-recent-activity first; stories inside a group are ordered
   * chronologically for playback. Only the viewer and owners whose
   * `storiesVisibility` allows the viewer are included.
   */
  listActiveFeedForViewer(viewerId: string): Promise<StoryFeedGroup[]>;

  /**
   * Deletes a story only when it belongs to `userId`.
   *
   * Returns whether a row was removed so the service can distinguish "not
   * mine" from "deleted" without leaking ownership.
   */
  deleteOwned(id: string, userId: string): Promise<boolean>;
}
