"use server";

import {
  bundleParamsInputSchema,
  prekeyReplenishmentInputSchema,
} from "@/features/e2ee/contract/inputs";
import type { E2eeBundle } from "@/features/e2ee/domain/e2ee";
import { replenishPrekeysCommand, fetchBundleCommand } from "@/features/e2ee/server/commands";
import { toActionError, type ActionResult } from "@/shared/lib/action-result";

export async function replenishPrekeysAction(raw: unknown): Promise<ActionResult<void>> {
  const parsed = prekeyReplenishmentInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid prekey replenishment input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    await replenishPrekeysCommand(parsed.data);
    return { ok: true, data: undefined };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function fetchBundleAction(raw: unknown): Promise<ActionResult<E2eeBundle>> {
  const parsed = bundleParamsInputSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid bundle request",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const bundle = await fetchBundleCommand(parsed.data.userId, parsed.data.deviceId);
    return { ok: true, data: bundle };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
