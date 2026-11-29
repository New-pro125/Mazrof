"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { setSessionCookies } from "@/shared/server/auth";

import { loginInputSchema } from "@/features/auth/contract/login.inputs";
import type { MfaChallenge, SessionUser } from "@/features/auth/domain/session";
import { invalidateAuth } from "@/features/auth/server/cache";
import { login } from "@/features/auth/server/commands";

export async function loginAction(raw: unknown): Promise<ActionResult<SessionUser | MfaChallenge>> {
  const parsed = loginInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const result = await login(parsed.data);
    if ("mfaRequired" in result) return { ok: true, data: result };

    setSessionCookies(result.tokens);
    invalidateAuth(result.user.id);
    return { ok: true, data: result.user };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
