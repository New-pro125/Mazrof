import "server-only";

import { UnauthorizedError } from "@/shared/lib/errors";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { toBlockedUsers } from "../contract/blocks";
import { toViewerSettings } from "../contract/me";
import { toPrivacySettings } from "../contract/privacy";
import { toSessions } from "../contract/sessions";
import { toStoragePreferences } from "../contract/storage";
import type { SettingsSnapshot } from "../domain/settings";

import { fetchBlockedUsers, fetchMe, fetchPrivacy, fetchSessions, fetchStorage } from "./gateway";

export async function getSettingsSnapshot(): Promise<SettingsSnapshot> {
  await requireSession();
  const token = getAccessToken();
  if (!token) throw new UnauthorizedError();
  const [me, privacy, blockedUsers, sessions, storage] = await Promise.all([
    fetchMe(token),
    fetchPrivacy(token),
    fetchBlockedUsers(token),
    fetchSessions(token),
    fetchStorage(token),
  ]);
  return {
    viewer: toViewerSettings(me),
    privacy: toPrivacySettings(privacy),
    blockedUsers: toBlockedUsers(blockedUsers),
    sessions: toSessions(sessions),
    storage: toStoragePreferences(storage),
  };
}
