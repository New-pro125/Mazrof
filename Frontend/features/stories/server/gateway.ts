import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope, putToExternalUrl } from "@/shared/server/http";

import {
  parseMediaDownloadDto,
  parseResolvedStoryMediaDto,
  parseStoryDto,
  parseStoryFeedDto,
  parseStoryListDto,
} from "../contract/dto";
import type {
  CreateStoryInput,
  DeleteStoryInput,
  ResolveStoryMediaInput,
} from "../contract/inputs";

function parseWith<T>(parse: (value: unknown) => T, value: unknown): T {
  try {
    return parse(value);
  } catch (error) {
    throw new ContractError("Invalid stories response", error);
  }
}

export async function fetchStoryFeed(token: string) {
  return parseWith(
    parseStoryFeedDto,
    await backendFetch<unknown>("/api/stories/feed", { cache: "no-store", token }),
  );
}

export async function fetchMyStories(token: string) {
  return parseWith(
    parseStoryListDto,
    await backendFetch<unknown>("/api/stories", { cache: "no-store", token }),
  );
}

export async function fetchUserStories(token: string, userId: string) {
  return parseWith(
    parseStoryListDto,
    await backendFetch<unknown>(`/api/stories/users/${encodeURIComponent(userId)}`, {
      cache: "no-store",
      token,
    }),
  );
}

export async function postStory(token: string, input: CreateStoryInput) {
  return parseWith(
    parseStoryDto,
    await backendFetch<unknown>("/api/stories", {
      cache: "no-store",
      method: "POST",
      token,
      body: JSON.stringify(input),
    }),
  );
}

export async function removeStory(token: string, { id }: DeleteStoryInput): Promise<void> {
  await backendFetchEnvelope<null>(`/api/stories/${encodeURIComponent(id)}`, {
    cache: "no-store",
    method: "DELETE",
    token,
  });
}

export async function resolveMedia(token: string, { objectKey }: ResolveStoryMediaInput) {
  return parseWith(
    parseResolvedStoryMediaDto,
    await backendFetch<unknown>("/api/media/resolve", {
      cache: "no-store",
      method: "POST",
      token,
      body: JSON.stringify({ objectKey }),
    }),
  );
}

export type StoryUploadTicket = {
  mediaId: string;
  objectKey: string;
  uploadUrl: string;
  headers: Record<string, string>;
};

export async function requestStoryUpload(
  token: string,
  contentType: string,
  sizeBytes: number,
): Promise<StoryUploadTicket> {
  return backendFetch<StoryUploadTicket>("/api/media/uploads", {
    cache: "no-store",
    token,
    method: "POST",
    body: JSON.stringify({ contentType, sizeBytes }),
  });
}

export async function putStoryUpload(
  ticket: StoryUploadTicket,
  contentType: string,
  body: ArrayBuffer,
): Promise<void> {
  await putToExternalUrl(ticket.uploadUrl, {
    headers: { ...ticket.headers, "Content-Type": contentType },
    body,
  });
}

export async function finalizeStoryUpload(token: string, mediaId: string): Promise<void> {
  await backendFetchEnvelope<null>(`/api/media/${encodeURIComponent(mediaId)}/finalize`, {
    cache: "no-store",
    token,
    method: "POST",
  });
}

export async function getMedia(token: string, mediaId: string) {
  return parseWith(
    parseMediaDownloadDto,
    await backendFetch<unknown>(`/api/media/${encodeURIComponent(mediaId)}`, {
      cache: "no-store",
      token,
    }),
  );
}

export async function deleteMedia(token: string, mediaId: string): Promise<void> {
  await backendFetchEnvelope<null>(`/api/media/${encodeURIComponent(mediaId)}`, {
    cache: "no-store",
    token,
    method: "DELETE",
  });
}
