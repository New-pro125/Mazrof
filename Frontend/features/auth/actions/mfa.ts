"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { clearSessionCookies } from "@/shared/server/auth";

import { mfaCodeRequestSchema } from "../contract/mfa.inputs";
import type { MfaEnrollment, MfaStatus } from "../domain/mfa";
import {
  confirmMfaEnrollment,
  disableMfa,
  getMfaStatus,
  logoutAllSessions,
  regenerateRecoveryCodes,
  startMfaEnrollment,
} from "../server/commands";

function parseCode(raw: unknown): string | null {
  const parsed = mfaCodeRequestSchema.safeParse(raw);
  return parsed.success ? parsed.data.code : null;
}

export async function mfaStatusAction(): Promise<ActionResult<MfaStatus>> {
  try {
    return { ok: true, data: await getMfaStatus() };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function startMfaEnrollmentAction(): Promise<ActionResult<MfaEnrollment>> {
  try {
    return { ok: true, data: await startMfaEnrollment() };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function confirmMfaEnrollmentAction(raw: unknown): Promise<ActionResult<string[]>> {
  const code = parseCode(raw);
  if (!code) return { ok: false, error: { code: "VALIDATION", message: "Code must be 6 digits." } };

  try {
    return { ok: true, data: await confirmMfaEnrollment(code) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function disableMfaAction(raw: unknown): Promise<ActionResult<null>> {
  const code = parseCode(raw);
  if (!code) return { ok: false, error: { code: "VALIDATION", message: "Code must be 6 digits." } };

  try {
    await disableMfa(code);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function regenerateRecoveryCodesAction(raw: unknown): Promise<ActionResult<string[]>> {
  const code = parseCode(raw);
  if (!code) return { ok: false, error: { code: "VALIDATION", message: "Code must be 6 digits." } };

  try {
    return { ok: true, data: await regenerateRecoveryCodes(code) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function logoutAllAction(): Promise<ActionResult<null>> {
  try {
    await logoutAllSessions();
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  } finally {
    clearSessionCookies();
  }
}
