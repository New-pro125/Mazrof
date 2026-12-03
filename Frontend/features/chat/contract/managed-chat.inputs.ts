import { z } from "zod";

import { chatIdDtoSchema, selfDestructPresetSchema } from "./chat.dto";

export const memberRefSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^@/, "").toLowerCase())
  .refine(
    (value) => chatIdDtoSchema.safeParse(value).success || /^[a-z][a-z0-9_]{4,31}$/.test(value),
    "Use a UUID or an @username",
  );

export const createGroupInputSchema = z.object({
  title: z.string().trim().min(1).max(128),
  members: z.array(memberRefSchema).max(256).default([]),
});
export const createChannelInputSchema = z.object({
  title: z.string().trim().min(1).max(128),
  description: z.string().trim().max(280).optional(),
});
export const chatIdInputSchema = z.object({ chatId: chatIdDtoSchema });
export const tokenInputSchema = z.object({ token: z.string().trim().min(1).max(128) });
export const visibilityInputSchema = z.object({
  chatId: chatIdDtoSchema,
  visibility: z.enum(["private", "public"]),
});
export const memberSearchInputSchema = z.object({
  chatId: chatIdDtoSchema,
  query: z.string().trim().min(1).max(100),
});
export const addMembersInputSchema = z.object({
  chatId: chatIdDtoSchema,
  members: z.array(memberRefSchema).min(1).max(256),
});
export const memberInputSchema = z.object({
  chatId: chatIdDtoSchema,
  userId: chatIdDtoSchema,
});
export const setRoleInputSchema = memberInputSchema.extend({ promote: z.boolean() });
export const muteInputSchema = z.object({
  chatId: chatIdDtoSchema,
  preset: z.enum(["8h", "7d", "forever"]).nullable(),
});
export const selfDestructInputSchema = z.object({
  chatId: chatIdDtoSchema,
  preset: selfDestructPresetSchema.nullable(),
});

export type CreateGroupInput = z.infer<typeof createGroupInputSchema>;
export type CreateChannelInput = z.infer<typeof createChannelInputSchema>;
export type AddMembersInput = z.infer<typeof addMembersInputSchema>;
export type MuteInput = z.infer<typeof muteInputSchema>;
export type SelfDestructInput = z.infer<typeof selfDestructInputSchema>;
