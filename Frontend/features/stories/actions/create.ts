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

/**
 * Keys include the authenticated user so one user's cached story cannot be returned to another.
 * Only successes are cached; a failed submit may be retried with the same client id.
 */
type CompletedSubmission = {
  result: ActionResult<Story>;
  completedAt: number;
};

const inFlightSubmissions = new Map<string, Promise<ActionResult<Story>>>();
const completedSubmissions = new Map<string, CompletedSubmission>();
const MAX_TRACKED_RESULTS = 128;
const COMPLETED_SUBMISSION_TTL_MS = 5 * 60 * 1000;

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

  let sessionId: string;
  let token: string;
  try {
    const session = await requireSession();
    sessionId = session.id;
    const accessToken = getAccessToken();
    if (!accessToken) {
      return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    }
    token = accessToken;
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }

  const key = `${sessionId}:${clientId}`;
  const pending = inFlightSubmissions.get(key);
  if (pending) return pending;
  const completed = completedSubmissions.get(key);
  if (completed) {
    if (Date.now() - completed.completedAt <= COMPLETED_SUBMISSION_TTL_MS) {
      return completed.result;
    }
    completedSubmissions.delete(key);
  }

  const operation: Promise<ActionResult<Story>> = (async () => {
    try {
      return { ok: true, data: await createMediaStoryCommand(token, parsed.data) };
    } catch (error) {
      return { ok: false, error: toActionError(error) };
    }
  })();

  inFlightSubmissions.set(key, operation);
  const result = await operation;
  inFlightSubmissions.delete(key);
  if (result.ok) {
    if (completedSubmissions.size >= MAX_TRACKED_RESULTS) {
      const oldest = completedSubmissions.keys().next().value;
      if (oldest !== undefined) completedSubmissions.delete(oldest);
    }
    completedSubmissions.set(key, { result, completedAt: Date.now() });
  }
  return result;
}
