"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { updateStorageSchema } from "../contract/storage";
import type { StoragePreferences } from "../domain/settings";
import { updateStorageCommand } from "../server/commands";

export async function updateStorageAction(raw: unknown): Promise<ActionResult<StoragePreferences>> {
  const parsed = updateStorageSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid storage preferences." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return {
      ok: true,
      data: await updateStorageCommand({ userId: session.id, accessToken: token }, parsed.data),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
