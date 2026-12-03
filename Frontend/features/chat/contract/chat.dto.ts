import { z } from "zod";

import { SELF_DESTRUCT_PRESETS } from "../domain/chat";

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const chatIdDtoSchema = z.string().regex(uuidRegex);

export const selfDestructPresetSchema = z.enum(SELF_DESTRUCT_PRESETS);

export const chatParticipantDtoSchema = z
  .object({
    userId: chatIdDtoSchema,
    username: z.string().nullable(),
    displayName: z.string(),
    avatarKey: z.string().nullable(),
  })
  .passthrough();

export const chatViewDtoSchema = z
  .object({
    id: chatIdDtoSchema,
    type: z.enum(["direct", "secret", "group", "channel"]),
    visibility: z.enum(["private", "public"]).nullable(),
    description: z.string().nullable(),
    title: z.string().nullable(),
    unreadCount: z.number().int().nonnegative(),
    selfDestructPreset: selfDestructPresetSchema.nullable().optional(),
    muted: z.boolean().optional(),
    muteExpiresAt: z.string().nullable().optional(),
    participants: z.array(chatParticipantDtoSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .passthrough();

export const chatListDtoSchema = z.array(chatViewDtoSchema);

export const messageViewDtoSchema = z
  .object({
    id: chatIdDtoSchema,
    chatId: chatIdDtoSchema,
    senderId: chatIdDtoSchema,
    type: z.enum(["text", "system", "secret", "media"]),
    body: z.string().nullable(),
    replyToMessageId: chatIdDtoSchema.nullable(),
    forwardedFromChatId: chatIdDtoSchema.nullable(),
    forwardedFromMessageId: chatIdDtoSchema.nullable(),
    forwardedFromTitle: z.string().nullable(),
    editedAt: z.string().nullable(),
    deletedAt: z.string().nullable(),
    createdAt: z.string(),
    readAt: z.string().nullable(),
    pinnedAt: z.string().nullable(),
    pinExpiresAt: z.string().nullable(),
    media: z
      .object({
        mediaId: chatIdDtoSchema,
        kind: z.string(),
        contentType: z.string(),
        sizeBytes: z.number().int().positive(),
        caption: z.string().nullable(),
        durationMs: z.number().int().nullable(),
        width: z.number().int().nullable(),
        height: z.number().int().nullable(),
        downloadUrl: z.string(),
        expiresAt: z.string(),
      })
      .nullable(),
    mentions: z.array(
      z.object({
        userId: chatIdDtoSchema,
        username: z.string().nullable(),
        displayName: z.string(),
      }),
    ),
  })
  .passthrough();

export const messageListDtoSchema = z.array(messageViewDtoSchema);

export const paginationMetaDtoSchema = z
  .object({
    pagination: z.object({ nextCursor: z.string().nullable() }).passthrough(),
  })
  .passthrough();

export const readWatermarkDtoSchema = z
  .object({
    chatId: chatIdDtoSchema,
    lastReadMessageId: chatIdDtoSchema.nullable(),
    lastReadAt: z.string().nullable(),
  })
  .passthrough();

export const draftDtoSchema = z
  .object({
    body: z.string(),
    updatedAt: z.string(),
  })
  .passthrough();

export const pinDtoSchema = z
  .object({
    messageId: chatIdDtoSchema,
    pinnedAt: z.string(),
    expiresAt: z.string(),
  })
  .passthrough();

export const mentionDtoSchema = z
  .object({
    id: chatIdDtoSchema,
    chatId: chatIdDtoSchema,
    messageId: chatIdDtoSchema,
    createdAt: z.string(),
    readAt: z.string().nullable(),
    mentionedBy: chatParticipantDtoSchema,
  })
  .passthrough();

export const mentionInboxDtoSchema = z
  .object({
    unreadCount: z.number().int().nonnegative(),
    mentions: z.array(mentionDtoSchema),
  })
  .passthrough();

export const mentionReadDtoSchema = z
  .object({
    id: chatIdDtoSchema,
    readAt: z.string(),
  })
  .passthrough();

export const mentionMarkReadDtoSchema = z
  .object({
    marked: z.number().int().nonnegative(),
  })
  .passthrough();
