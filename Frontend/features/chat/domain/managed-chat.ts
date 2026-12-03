import type { SelfDestructPreset } from "./chat";

export type MemberRole = "member" | "admin" | "owner" | "subscriber";
export type ManagedChatViewerRole = "none" | MemberRole;

export type Member = {
  userId: string;
  username: string | null;
  displayName: string;
  avatarKey: string | null;
  role: MemberRole;
  joinedAt: string;
};

export type InviteMeta = { tokenHint: string; createdAt: string; updatedAt: string };
export type InviteIssue = InviteMeta & { token: string; url: string; rotated: boolean };
export type MuteSetting = { chatId: string; muted: boolean; muteExpiresAt: string | null };
export type SelfDestructSetting = { preset: SelfDestructPreset | null };
export type MemberRef = string;
