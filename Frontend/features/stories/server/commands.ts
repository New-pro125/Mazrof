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
  deleteMedia,
  fetchMyStories,
  fetchStoryFeed,
  fetchUserStories,
  finalizeStoryUpload,
  getMedia,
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

export async function listUserStoriesCommand(token: string, userId: string): Promise<Story[]> {
  return fetchUserStories(token, userId);
}

export async function getMediaCommand(token: string, mediaId: string) {
  return getMedia(token, mediaId);
}

export async function deleteMediaCommand(token: string, mediaId: string): Promise<void> {
  return deleteMedia(token, mediaId);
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
  try {
    return await postStory(token, {
      ...(trimmedCaption ? { caption: trimmedCaption } : {}),
      mediaKey: ticket.objectKey,
    });
  } catch (error) {
    await deleteMedia(token, ticket.mediaId).catch(() => undefined);
    throw error;
  }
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
