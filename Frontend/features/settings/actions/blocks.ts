"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { userIdSchema } from "../contract/inputs";
import { blockUserCommand, unblockUserCommand } from "../server/commands";

export async function blockUserAction(userId: string): Promise<ActionResult<null>> {
  const parsed = userIdSchema.safeParse({ userId });
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid user id." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    await blockUserCommand({ userId: session.id, accessToken: token }, parsed.data.userId);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function unblockUserAction(userId: string): Promise<ActionResult<null>> {
  const parsed = userIdSchema.safeParse({ userId });
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid user id." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    await unblockUserCommand({ userId: session.id, accessToken: token }, parsed.data.userId);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
