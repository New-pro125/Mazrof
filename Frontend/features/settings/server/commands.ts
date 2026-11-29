import "server-only";

import { clearSessionCookies } from "@/shared/server/auth";

import { toViewerSettings } from "../contract/me";
import { toPrivacySettings } from "../contract/privacy";
import { toStoragePreferences } from "../contract/storage";
import type { SettingsSnapshot } from "../domain/settings";

import { settingsCache } from "./cache";
import {
  blockUser,
  clearAvatar,
  patchPrivacy,
  patchProfile,
  patchStorage,
  requestEmailChange,
  revokeSession,
  setAvatar,
  unblockUser,
  verifyEmailChange,
} from "./gateway";

type CommandContext = { userId: string; accessToken: string };

export async function updateProfileCommand(
  ctx: CommandContext,
  input: unknown,
): Promise<SettingsSnapshot["viewer"]> {
  const result = await patchProfile(ctx.accessToken, input);
  settingsCache.invalidate(ctx.userId);
  return toViewerSettings(result);
}

export async function updatePrivacyCommand(ctx: CommandContext, input: unknown) {
  const result = await patchPrivacy(ctx.accessToken, input);
  settingsCache.invalidate(ctx.userId);
  return toPrivacySettings(result);
}

export async function blockUserCommand(ctx: CommandContext, userId: string) {
  await blockUser(ctx.accessToken, userId);
  settingsCache.invalidate(ctx.userId);
}

export async function unblockUserCommand(ctx: CommandContext, userId: string) {
  await unblockUser(ctx.accessToken, userId);
  settingsCache.invalidate(ctx.userId);
}

export async function revokeSessionCommand(ctx: CommandContext, sessionId: string) {
  await revokeSession(ctx.accessToken, sessionId);
  settingsCache.invalidate(ctx.userId);
}

export async function setAvatarCommand(ctx: CommandContext, mediaId: string) {
  const result = await setAvatar(ctx.accessToken, mediaId);
  settingsCache.invalidate(ctx.userId);
  return toViewerSettings(result);
}

export async function clearAvatarCommand(ctx: CommandContext) {
  const result = await clearAvatar(ctx.accessToken);
  settingsCache.invalidate(ctx.userId);
  return toViewerSettings(result);
}

export async function requestEmailChangeCommand(ctx: CommandContext, email: string) {
  const message = await requestEmailChange(ctx.accessToken, email);
  settingsCache.invalidate(ctx.userId);
  return message;
}

export async function updateStorageCommand(ctx: CommandContext, input: unknown) {
  const result = await patchStorage(ctx.accessToken, input);
  settingsCache.invalidate(ctx.userId);
  return toStoragePreferences(result);
}

export async function verifyEmailChangeCommand(ctx: CommandContext, code: string) {
  await verifyEmailChange(ctx.accessToken, code);
  clearSessionCookies();
  settingsCache.invalidate(ctx.userId);
}
