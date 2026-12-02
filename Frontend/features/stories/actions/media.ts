"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { mediaIdInputSchema, resolveStoryMediaInputSchema } from "../contract/inputs";
import type { MediaDownload, ResolvedStoryMedia } from "../domain/stories";
import { deleteMediaCommand, getMediaCommand, resolveStoryMediaCommand } from "../server/commands";

export async function resolveStoryMediaAction(
  raw: unknown,
): Promise<ActionResult<ResolvedStoryMedia>> {
  const parsed = resolveStoryMediaInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid media object key." } };
  }
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return { ok: true, data: await resolveStoryMediaCommand(token, parsed.data) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function getMediaAction(raw: unknown): Promise<ActionResult<MediaDownload>> {
  const parsed = mediaIdInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid media id." } };
  }
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return { ok: true, data: await getMediaCommand(token, parsed.data.mediaId) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function deleteMediaAction(raw: unknown): Promise<ActionResult<null>> {
  const parsed = mediaIdInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid media id." } };
  }
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    await deleteMediaCommand(token, parsed.data.mediaId);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
