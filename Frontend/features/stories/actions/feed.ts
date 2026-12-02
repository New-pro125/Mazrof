"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { userStoriesInputSchema } from "../contract/inputs";
import type { Story, StoryFeedGroup } from "../domain/stories";
import { listFeedCommand, listMyStoriesCommand, listUserStoriesCommand } from "../server/commands";

export async function listStoryFeedAction(): Promise<ActionResult<StoryFeedGroup[]>> {
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return { ok: true, data: await listFeedCommand(token) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function listMyStoriesAction(): Promise<ActionResult<Story[]>> {
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return { ok: true, data: await listMyStoriesCommand(token) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function listUserStoriesAction(raw: unknown): Promise<ActionResult<Story[]>> {
  const parsed = userStoriesInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid user id." } };
  }
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return { ok: true, data: await listUserStoriesCommand(token, parsed.data.userId) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
