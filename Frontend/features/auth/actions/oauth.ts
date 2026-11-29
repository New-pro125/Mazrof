"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { setSessionCookies } from "@/shared/server/auth";

import type { MfaChallenge, SessionUser } from "@/features/auth/domain/session";
import { invalidateAuth } from "@/features/auth/server/cache";
import { oauthExchange } from "@/features/auth/server/commands";

export async function exchangeOAuthCodeAction(
  code: string,
): Promise<ActionResult<SessionUser | MfaChallenge>> {
  if (!code || code.length < 20) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid OAuth code" } };
  }

  try {
    const result = await oauthExchange(code);
    if ("mfaRequired" in result) return { ok: true, data: result };

    setSessionCookies(result.tokens);
    invalidateAuth(result.user.id);
    return { ok: true, data: result.user };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
