"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";

import {
  forgotPasswordInputSchema,
  resetPasswordInputSchema,
  verifyPasswordOtpInputSchema,
} from "../contract/password.inputs";
import {
  confirmPasswordReset,
  requestPasswordReset,
  verifyPasswordResetOtp,
} from "../server/commands";

export async function forgotPasswordAction(raw: unknown): Promise<ActionResult<string>> {
  const parsed = forgotPasswordInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid email" } };
  }

  try {
    const message = await requestPasswordReset(parsed.data);
    return { ok: true, data: message ?? "Check your email for a reset link" };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function verifyPasswordOtpAction(raw: unknown): Promise<ActionResult<string>> {
  const parsed = verifyPasswordOtpInputSchema.safeParse(raw);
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
    const verified = await verifyPasswordResetOtp(parsed.data);
    return { ok: true, data: verified.resetToken };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function resetPasswordAction(raw: unknown): Promise<ActionResult<string>> {
  const parsed = resetPasswordInputSchema.safeParse(raw);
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
    await confirmPasswordReset(parsed.data);
    return { ok: true, data: "Password updated" };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
