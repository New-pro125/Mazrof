"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { avatarSchema } from "../contract/inputs";
import type { ViewerSettings } from "../domain/settings";
import { clearAvatarCommand, setAvatarCommand } from "../server/commands";

export async function setAvatarAction(mediaId: string): Promise<ActionResult<ViewerSettings>> {
  const parsed = avatarSchema.safeParse({ mediaId });
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid media id." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return {
      ok: true,
      data: await setAvatarCommand({ userId: session.id, accessToken: token }, parsed.data.mediaId),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function clearAvatarAction(): Promise<ActionResult<ViewerSettings>> {
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return {
      ok: true,
      data: await clearAvatarCommand({ userId: session.id, accessToken: token }),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
