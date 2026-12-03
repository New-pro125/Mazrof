import type {
  InviteIssue,
  InviteMeta,
  Member,
  MuteSetting,
  SelfDestructSetting,
} from "../domain/managed-chat";

import type {
  inviteIssueDtoSchema,
  inviteMetaDtoSchema,
  memberDtoSchema,
  muteSettingDtoSchema,
  selfDestructSettingDtoSchema,
} from "./managed-chat.dto";

export function toMember(dto: ReturnType<typeof memberDtoSchema.parse>): Member {
  return {
    userId: dto.userId,
    username: dto.username,
    displayName: dto.displayName,
    avatarKey: dto.avatarKey,
    role: dto.role,
    joinedAt: dto.joinedAt,
  };
}
export function toInviteMeta(dto: ReturnType<typeof inviteMetaDtoSchema.parse>): InviteMeta {
  return { tokenHint: dto.tokenHint, createdAt: dto.createdAt, updatedAt: dto.updatedAt };
}
export function toInviteIssue(dto: ReturnType<typeof inviteIssueDtoSchema.parse>): InviteIssue {
  return { ...toInviteMeta(dto), token: dto.token, url: dto.url, rotated: dto.rotated };
}
export function toMuteSetting(dto: ReturnType<typeof muteSettingDtoSchema.parse>): MuteSetting {
  return { chatId: dto.chatId, muted: dto.muted, muteExpiresAt: dto.muteExpiresAt };
}
export function toSelfDestructSetting(
  dto: ReturnType<typeof selfDestructSettingDtoSchema.parse>,
): SelfDestructSetting {
  return { preset: dto.preset };
}
