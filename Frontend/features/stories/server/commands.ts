import "server-only";

import type {
  CreateStoryInput,
  DeleteStoryInput,
  ResolveStoryMediaInput,
} from "../contract/inputs";
import type { ResolvedStoryMedia, Story, StoryFeedGroup } from "../domain/stories";

import { fetchMyStories, fetchStoryFeed, postStory, removeStory, resolveMedia } from "./gateway";

export async function listFeedCommand(token: string): Promise<StoryFeedGroup[]> {
  return fetchStoryFeed(token);
}

export async function listMyStoriesCommand(token: string): Promise<Story[]> {
  return fetchMyStories(token);
}

export async function createStoryCommand(token: string, input: CreateStoryInput): Promise<Story> {
  return postStory(token, input);
}

export async function deleteStoryCommand(token: string, input: DeleteStoryInput): Promise<void> {
  await removeStory(token, input);
}

export async function resolveStoryMediaCommand(
  token: string,
  input: ResolveStoryMediaInput,
): Promise<ResolvedStoryMedia> {
  return resolveMedia(token, input);
}
