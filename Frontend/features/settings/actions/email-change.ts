"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { emailChangeSchema, otpSchema } from "../contract/inputs";
import { requestEmailChangeCommand, verifyEmailChangeCommand } from "../server/commands";

export async function requestEmailChangeAction(raw: unknown): Promise<ActionResult<string>> {
  const input = typeof raw === "string" ? { email: raw } : raw;
  const parsed = emailChangeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid email address." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return {
      ok: true,
      data: await requestEmailChangeCommand(
        { userId: session.id, accessToken: token },
        parsed.data.email,
      ),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function verifyEmailChangeAction(raw: unknown): Promise<ActionResult<null>> {
  const input = typeof raw === "string" ? { code: raw } : raw;
  const parsed = otpSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid verification code." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    await verifyEmailChangeCommand({ userId: session.id, accessToken: token }, parsed.data.code);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
