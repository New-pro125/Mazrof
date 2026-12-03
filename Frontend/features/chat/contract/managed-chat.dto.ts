import { z } from "zod";

import { chatIdDtoSchema, selfDestructPresetSchema } from "./chat.dto";

export const memberDtoSchema = z
  .object({
    userId: chatIdDtoSchema,
    username: z.string().nullable(),
    displayName: z.string(),
    avatarKey: z.string().nullable(),
    role: z.enum(["member", "admin", "owner", "subscriber"]),
    joinedAt: z.string(),
  })
  .passthrough();

export const memberListDtoSchema = z.array(memberDtoSchema);

export const inviteMetaDtoSchema = z
  .object({ tokenHint: z.string().length(4), createdAt: z.string(), updatedAt: z.string() })
  .passthrough();

export const inviteIssueDtoSchema = inviteMetaDtoSchema.extend({
  token: z.string().min(1).max(128),
  url: z.string(),
  rotated: z.boolean(),
});

export const muteSettingDtoSchema = z
  .object({ chatId: chatIdDtoSchema, muted: z.boolean(), muteExpiresAt: z.string().nullable() })
  .passthrough();

export const selfDestructSettingDtoSchema = z
  .object({ preset: selfDestructPresetSchema.nullable() })
  .passthrough();
