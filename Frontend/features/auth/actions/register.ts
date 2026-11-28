"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { setSessionCookies } from "@/shared/server/auth";

import { registerActionInputSchema } from "../contract/register.inputs";
import type { SessionUser } from "../domain/session";
import { invalidateAuth } from "../server/cache";
import { register } from "../server/commands";

export async function registerAction(raw: unknown): Promise<ActionResult<SessionUser>> {
  const parsed = registerActionInputSchema.safeParse(raw);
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
    const result = await register(parsed.data);
    setSessionCookies(result.tokens);
    invalidateAuth(result.user.id);
    return { ok: true, data: result.user };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
