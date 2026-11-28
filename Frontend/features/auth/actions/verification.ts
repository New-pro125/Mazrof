"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, setSessionCookies } from "@/shared/server/auth";

import { otpInputSchema, verifyMfaInputSchema } from "../contract/otp.inputs";
import type { SessionUser } from "../domain/session";
import { invalidateAuth } from "../server/cache";
import { resendEmail, verifyEmail, verifyMfa } from "../server/commands";

export async function verifyEmailAction(raw: unknown): Promise<ActionResult<null>> {
  const accessToken = getAccessToken();
  if (!accessToken) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
  const parsed = otpInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "OTP must be 6 digits." } };
  }

  try {
    await verifyEmail(parsed.data, accessToken);
    const { requireSession } = await import("@/shared/server/auth");
    const session = await requireSession();
    invalidateAuth(session.id);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function verifyMfaAction(raw: unknown): Promise<ActionResult<SessionUser>> {
  const parsed = verifyMfaInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "OTP must be 6 digits." } };
  }

  try {
    const result = await verifyMfa(parsed.data);
    setSessionCookies(result.tokens);
    invalidateAuth(result.user.id);
    return { ok: true, data: result.user };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function resendVerificationAction(): Promise<ActionResult<string>> {
  const accessToken = getAccessToken();
  if (!accessToken) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };

  try {
    const message = await resendEmail(accessToken);
    return { ok: true, data: message ?? "A new verification code has been sent." };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
