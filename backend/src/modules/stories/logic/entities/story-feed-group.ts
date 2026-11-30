import type { StoryRecord } from '@/modules/stories/logic/entities/story-record.js';

/** Display information for the owner of a feed group. */
export interface StoryFeedOwner {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}

/** Active stories for one owner, ordered for playback. */
export interface StoryFeedGroup {
  owner: StoryFeedOwner;
  stories: StoryRecord[];
}
