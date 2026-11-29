"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope, putToExternalUrl } from "@/shared/server/http";

import { avatarSchema } from "../contract/inputs";
import type { ViewerSettings } from "../domain/settings";
import { clearAvatarCommand, setAvatarCommand } from "../server/commands";

type UploadTicket = {
  mediaId: string;
  uploadUrl: string;
  headers: Record<string, string>;
};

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

export async function uploadAvatarAction(file: File): Promise<ActionResult<ViewerSettings>> {
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    if (!file.type.startsWith("image/")) {
      return { ok: false, error: { code: "VALIDATION", message: "Avatar must be an image." } };
    }

    const ticket = await backendFetch<UploadTicket>("/api/media/uploads", {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify({ contentType: file.type, sizeBytes: file.size }),
    });

    await putToExternalUrl(ticket.uploadUrl, {
      headers: { ...ticket.headers, "Content-Type": file.type },
      body: await file.arrayBuffer(),
    });

    await backendFetchEnvelope<null>(`/api/media/${ticket.mediaId}/finalize`, {
      cache: "no-store",
      token,
      method: "POST",
    });

    const me = await setAvatarCommand({ userId: session.id, accessToken: token }, ticket.mediaId);
    return { ok: true, data: me };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
