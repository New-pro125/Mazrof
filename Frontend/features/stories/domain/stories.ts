/** Display information for the owner of a story group. */
export type StoryOwner = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

/** A single ephemeral story as stored by the backend. */
export type Story = {
  id: string;
  userId: string;
  caption: string | null;
  mediaKey: string | null;
  expiresAt: string;
  createdAt: string;
};

/** One owner and their stories, ordered for playback. */
export type StoryFeedGroup = {
  owner: StoryOwner;
  stories: Story[];
};

/** A ready object key resolved to a short-lived download URL. */
export type ResolvedStoryMedia = {
  objectKey: string;
  downloadUrl: string;
  contentType: string;
  expiresAt: string;
};
