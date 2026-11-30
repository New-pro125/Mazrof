import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import {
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
