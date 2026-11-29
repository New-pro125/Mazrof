"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { updatePrivacySchema } from "../contract/privacy";
import type { PrivacySettings } from "../domain/settings";
import { updatePrivacyCommand } from "../server/commands";

export async function updatePrivacyAction(raw: unknown): Promise<ActionResult<PrivacySettings>> {
  const parsed = updatePrivacySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid privacy settings." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return {
      ok: true,
      data: await updatePrivacyCommand({ userId: session.id, accessToken: token }, parsed.data),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
