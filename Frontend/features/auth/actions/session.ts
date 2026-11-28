"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { clearSessionCookies, getAccessToken, getRefreshToken } from "@/shared/server/auth";

import type { SessionUser } from "../domain/session";
import { logout } from "../server/commands";
import { getViewer } from "../server/queries";

export async function getViewerAction(): Promise<ActionResult<SessionUser>> {
  try {
    return { ok: true, data: await getViewer() };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function logoutAction(): Promise<ActionResult<null>> {
  const accessToken = getAccessToken();
  const refreshToken = getRefreshToken();

  try {
    if (accessToken && refreshToken) await logout(accessToken, refreshToken);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  } finally {
    clearSessionCookies();
  }
}
