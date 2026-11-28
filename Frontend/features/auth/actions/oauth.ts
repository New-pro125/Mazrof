"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { setSessionCookies } from "@/shared/server/auth";

import type { SessionUser } from "../domain/session";
import { invalidateAuth } from "../server/cache";
import { oauthExchange } from "../server/commands";

export async function exchangeOAuthCodeAction(code: string): Promise<ActionResult<SessionUser>> {
  if (!code || code.length < 20) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid OAuth code" } };
  }

  try {
    const result = await oauthExchange(code);
    setSessionCookies(result.tokens);
    invalidateAuth(result.user.id);
    return { ok: true, data: result.user };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
