"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { resolveStoryMediaInputSchema } from "../contract/inputs";
import type { ResolvedStoryMedia } from "../domain/stories";
import { resolveStoryMediaCommand } from "../server/commands";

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
