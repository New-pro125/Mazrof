"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { sessionIdSchema } from "../contract/inputs";
import { revokeSessionCommand } from "../server/commands";

export async function revokeSessionAction(sessionId: string): Promise<ActionResult<null>> {
  const parsed = sessionIdSchema.safeParse({ sessionId });
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid session id." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    await revokeSessionCommand({ userId: session.id, accessToken: token }, parsed.data.sessionId);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
