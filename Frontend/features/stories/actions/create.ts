"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import {
  createMediaStoryInputSchema,
  createStoryInputSchema,
  STORY_MEDIA_CONTENT_TYPES,
  STORY_MEDIA_MAX_BYTES,
  storyMediaContentType,
} from "../contract/inputs";
import type { Story } from "../domain/stories";
import { createMediaStoryCommand, createStoryCommand } from "../server/commands";

/** One entry per client submit intent; resolved results are reused so retries never duplicate stories. */
const submissions = new Map<string, Promise<ActionResult<Story>>>();
const MAX_TRACKED_SUBMISSIONS = 128;

export async function createStoryAction(raw: unknown): Promise<ActionResult<Story>> {
  const parsed = createStoryInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid story input." } };
  }
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return { ok: true, data: await createStoryCommand(token, parsed.data) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function createMediaStoryAction(raw: unknown): Promise<ActionResult<Story>> {
  const parsed = createMediaStoryInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid story media input." } };
  }

  const { file, clientId } = parsed.data;
  const contentType = storyMediaContentType(file.type);
  if (!STORY_MEDIA_CONTENT_TYPES.some((allowed) => allowed === contentType)) {
    return {
      ok: false,
      error: { code: "VALIDATION", message: "Stories support image and video files only." },
    };
  }
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > STORY_MEDIA_MAX_BYTES) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Story media size must be between 1 byte and 50 MB.",
      },
    };
  }

  const existing = submissions.get(clientId);
  if (existing) return existing;

  const operation: Promise<ActionResult<Story>> = (async () => {
    try {
      await requireSession();
      const token = getAccessToken();
      if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
      return { ok: true, data: await createMediaStoryCommand(token, parsed.data) };
    } catch (error) {
      return { ok: false, error: toActionError(error) };
    }
  })();

  if (submissions.size >= MAX_TRACKED_SUBMISSIONS) {
    const oldest = submissions.keys().next().value;
    if (oldest !== undefined) submissions.delete(oldest);
  }
  submissions.set(clientId, operation);
  return operation;
}
