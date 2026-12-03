import type { Chat, MentionInboxItem, Message, ReadWatermark } from "../domain/chat";

import type {
  chatViewDtoSchema,
  mentionDtoSchema,
  messageViewDtoSchema,
  readWatermarkDtoSchema,
} from "./chat.dto";

type ChatDto = ReturnType<typeof chatViewDtoSchema.parse>;
type MessageDto = ReturnType<typeof messageViewDtoSchema.parse>;
type ReadWatermarkDto = ReturnType<typeof readWatermarkDtoSchema.parse>;
type MentionDto = ReturnType<typeof mentionDtoSchema.parse>;

export function toChat(dto: ChatDto): Chat {
  return {
    id: dto.id,
    type: dto.type,
    visibility: dto.visibility,
    description: dto.description,
    title: dto.title,
    unreadCount: dto.unreadCount,
    participants: dto.participants.map((participant) => ({
      userId: participant.userId,
      username: participant.username,
      displayName: participant.displayName,
      avatarKey: participant.avatarKey,
    })),
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    ...(dto.selfDestructPreset !== undefined ? { selfDestructPreset: dto.selfDestructPreset } : {}),
    ...(dto.muted !== undefined ? { muted: dto.muted } : {}),
    ...(dto.muteExpiresAt !== undefined ? { muteExpiresAt: dto.muteExpiresAt } : {}),
  };
}

export function toMessage(dto: MessageDto): Message {
  return {
    id: dto.id,
    chatId: dto.chatId,
    senderId: dto.senderId,
    type: dto.type,
    body: dto.body,
    replyToMessageId: dto.replyToMessageId,
    forwardedFromChatId: dto.forwardedFromChatId,
    forwardedFromMessageId: dto.forwardedFromMessageId,
    forwardedFromTitle: dto.forwardedFromTitle,
    editedAt: dto.editedAt,
    deletedAt: dto.deletedAt,
    createdAt: dto.createdAt,
    readAt: dto.readAt,
    pinnedAt: dto.pinnedAt,
    pinExpiresAt: dto.pinExpiresAt,
    media: dto.media
      ? {
          mediaId: dto.media.mediaId,
          kind: dto.media.kind,
          contentType: dto.media.contentType,
          sizeBytes: dto.media.sizeBytes,
          caption: dto.media.caption,
          durationMs: dto.media.durationMs,
          width: dto.media.width,
          height: dto.media.height,
          downloadUrl: dto.media.downloadUrl,
          expiresAt: dto.media.expiresAt,
        }
      : null,
    mentions: dto.mentions.map((mention) => ({
      userId: mention.userId,
      username: mention.username,
      displayName: mention.displayName,
    })),
  };
}

export function toReadWatermark(dto: ReadWatermarkDto): ReadWatermark {
  return {
    chatId: dto.chatId,
    lastReadMessageId: dto.lastReadMessageId,
    lastReadAt: dto.lastReadAt,
  };
}

export function toMentionInboxItem(dto: MentionDto): MentionInboxItem {
  return {
    id: dto.id,
    chatId: dto.chatId,
    messageId: dto.messageId,
    createdAt: dto.createdAt,
    readAt: dto.readAt,
    mentionedBy: {
      userId: dto.mentionedBy.userId,
      username: dto.mentionedBy.username,
      displayName: dto.mentionedBy.displayName,
      avatarKey: dto.mentionedBy.avatarKey,
    },
  };
}
