"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { deleteStoryInputSchema } from "../contract/inputs";
import { deleteStoryCommand } from "../server/commands";

export async function deleteStoryAction(raw: unknown): Promise<ActionResult<null>> {
  const parsed = deleteStoryInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid story id." } };
  }
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    await deleteStoryCommand(token, parsed.data);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
