import "server-only";

import {
  storyMediaContentType,
  type CreateMediaStoryInput,
  type CreateStoryInput,
  type DeleteStoryInput,
  type ResolveStoryMediaInput,
} from "../contract/inputs";
import type { ResolvedStoryMedia, Story, StoryFeedGroup } from "../domain/stories";

import {
  fetchMyStories,
  fetchStoryFeed,
  finalizeStoryUpload,
  postStory,
  putStoryUpload,
  removeStory,
  requestStoryUpload,
  resolveMedia,
} from "./gateway";

export async function listFeedCommand(token: string): Promise<StoryFeedGroup[]> {
  return fetchStoryFeed(token);
}

export async function listMyStoriesCommand(token: string): Promise<Story[]> {
  return fetchMyStories(token);
}

export async function createStoryCommand(token: string, input: CreateStoryInput): Promise<Story> {
  return postStory(token, input);
}

export async function createMediaStoryCommand(
  token: string,
  { file, caption }: CreateMediaStoryInput,
): Promise<Story> {
  const contentType = storyMediaContentType(file.type);
  const ticket = await requestStoryUpload(token, contentType, file.size);
  await putStoryUpload(ticket, contentType, await file.arrayBuffer());
  await finalizeStoryUpload(token, ticket.mediaId);

  const trimmedCaption = caption?.trim();
  return postStory(token, {
    ...(trimmedCaption ? { caption: trimmedCaption } : {}),
    mediaKey: ticket.objectKey,
  });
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
