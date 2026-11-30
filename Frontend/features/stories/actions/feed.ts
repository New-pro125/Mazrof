"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import type { Story, StoryFeedGroup } from "../domain/stories";
import { listFeedCommand, listMyStoriesCommand } from "../server/commands";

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
