import { z } from "zod";

import type { MediaDownload, ResolvedStoryMedia, Story, StoryFeedGroup } from "../domain/stories";

/** Story ids are strings at the contract boundary; the backend enforces UUIDs. */
export const storyDtoSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  caption: z.string().nullable(),
  mediaKey: z.string().nullable(),
  expiresAt: z.string().datetime(),
  createdAt: z.string().datetime(),
});

/**
 * Feed owner avatar is the stored object key or null, not a presigned URL.
 * The viewer resolves it through the media resolve flow when it needs a URL.
 */
export const storyOwnerDtoSchema = z.object({
  id: z.string().min(1),
  username: z.string(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});

export const storyFeedGroupDtoSchema = z.object({
  owner: storyOwnerDtoSchema,
  stories: z.array(storyDtoSchema),
});

export const storyFeedDtoSchema = z.array(storyFeedGroupDtoSchema);
export const storyListDtoSchema = z.array(storyDtoSchema);

export const mediaResolveDtoSchema = z.object({
  objectKey: z.string().min(1),
  status: z.literal("ready"),
  contentType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  downloadUrl: z.string().url(),
  expiresAt: z.string().datetime(),
});

/** Mirrors the backend DownloadTicket returned by GET /api/media/:id and finalize. */
export const mediaDownloadDtoSchema = z.object({
  mediaId: z.string().min(1),
  status: z.literal("ready"),
  contentType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  sha256: z.string().min(1).nullable(),
  downloadUrl: z.string().url(),
  expiresAt: z.string().datetime(),
});

function toStory(dto: z.infer<typeof storyDtoSchema>): Story {
  return {
    id: dto.id,
    userId: dto.userId,
    caption: dto.caption,
    mediaKey: dto.mediaKey,
    expiresAt: dto.expiresAt,
    createdAt: dto.createdAt,
  };
}

export function parseStoryFeedDto(value: unknown): StoryFeedGroup[] {
  return storyFeedDtoSchema.parse(value).map((group) => ({
    owner: {
      id: group.owner.id,
      username: group.owner.username,
      displayName: group.owner.displayName,
      avatarUrl: group.owner.avatarUrl,
    },
    stories: group.stories.map(toStory),
  }));
}

export function parseStoryListDto(value: unknown): Story[] {
  return storyListDtoSchema.parse(value).map(toStory);
}

export function parseStoryDto(value: unknown): Story {
  return toStory(storyDtoSchema.parse(value));
}

export function parseResolvedStoryMediaDto(value: unknown): ResolvedStoryMedia {
  const resolved = mediaResolveDtoSchema.parse(value);
  return {
    objectKey: resolved.objectKey,
    downloadUrl: resolved.downloadUrl,
    contentType: resolved.contentType,
    expiresAt: resolved.expiresAt,
  };
}

export function parseMediaDownloadDto(value: unknown): MediaDownload {
  const media = mediaDownloadDtoSchema.parse(value);
  return {
    mediaId: media.mediaId,
    contentType: media.contentType,
    sizeBytes: media.sizeBytes,
    sha256: media.sha256,
    downloadUrl: media.downloadUrl,
    expiresAt: media.expiresAt,
  };
}
