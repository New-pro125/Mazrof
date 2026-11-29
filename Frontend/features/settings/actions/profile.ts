"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { updateProfileSchema } from "../contract/inputs";
import type { ViewerSettings } from "../domain/settings";
import { updateProfileCommand } from "../server/commands";

export async function updateProfileAction(raw: unknown): Promise<ActionResult<ViewerSettings>> {
  const parsed = updateProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid profile fields." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return {
      ok: true,
      data: await updateProfileCommand({ userId: session.id, accessToken: token }, parsed.data),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
