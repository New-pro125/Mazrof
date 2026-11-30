"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { createStoryInputSchema } from "../contract/inputs";
import type { Story } from "../domain/stories";
import { createStoryCommand } from "../server/commands";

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
