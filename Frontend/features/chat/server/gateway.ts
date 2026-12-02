import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { requireAccessToken } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import {
  chatListDtoSchema,
  draftDtoSchema,
  mentionInboxDtoSchema,
  mentionMarkReadDtoSchema,
  mentionReadDtoSchema,
  messageListDtoSchema,
  paginationMetaDtoSchema,
  pinDtoSchema,
  readWatermarkDtoSchema,
} from "../contract/chat.dto";
import { toChat, toMentionInboxItem, toMessage, toReadWatermark } from "../contract/chat.mapper";
import type {
  Chat,
  MentionInboxPage,
  MentionReadResult,
  Message,
  MessageDraft,
  MessagePin,
  Paged,
  ReadWatermark,
} from "../domain/chat";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid chat API response", error);
  }
}

function request(token: string, method?: string, body?: unknown) {
  return {
    cache: "no-store" as const,
    token,
    ...(method ? { method } : {}),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
}

export async function fetchChats(): Promise<Chat[]> {
  const raw = await backendFetch<unknown>("/api/chats", request(requireAccessToken()));
  return parse(chatListDtoSchema, raw).map(toChat);
}

export async function fetchMessages(chatId: string, cursor?: string): Promise<Paged<Message>> {
  const query = new URLSearchParams({ limit: "30" });
  if (cursor) query.set("cursor", cursor);
  const { data, meta } = await backendFetchEnvelope<unknown>(
    `/api/chats/${chatId}/messages?${query.toString()}`,
    request(requireAccessToken()),
  );
  const items = parse(messageListDtoSchema, data).map(toMessage);
  const pagination = parse(paginationMetaDtoSchema, meta ?? { pagination: { nextCursor: null } });
  return { items, nextCursor: pagination.pagination.nextCursor };
}

export async function searchMessages(
  chatId: string,
  q: string,
  cursor?: string,
): Promise<Paged<Message>> {
  const query = new URLSearchParams({ q, limit: "30" });
  if (cursor) query.set("cursor", cursor);
  const { data, meta } = await backendFetchEnvelope<unknown>(
    `/api/chats/${chatId}/messages/search?${query.toString()}`,
    request(requireAccessToken()),
  );
  const items = parse(messageListDtoSchema, data).map(toMessage);
  const pagination = parse(paginationMetaDtoSchema, meta ?? { pagination: { nextCursor: null } });
  return { items, nextCursor: pagination.pagination.nextCursor };
}

export async function postOpenDirect(participantId: string): Promise<Chat> {
  const raw = await backendFetch<unknown>(
    "/api/chats",
    request(requireAccessToken(), "POST", { participantId }),
  );
  return toChat(parse(chatListDtoSchema, [raw])[0]);
}

export async function postMessage(
  chatId: string,
  body: string,
  replyToMessageId?: string,
): Promise<Message> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/messages`,
    request(requireAccessToken(), "POST", {
      body,
      ...(replyToMessageId ? { replyToMessageId } : {}),
    }),
  );
  return toMessage(parse(messageListDtoSchema, [raw])[0]);
}

export async function patchMessage(
  chatId: string,
  messageId: string,
  body: string,
): Promise<Message> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/messages/${messageId}`,
    request(requireAccessToken(), "PATCH", { body }),
  );
  return toMessage(parse(messageListDtoSchema, [raw])[0]);
}

export async function removeMessage(chatId: string, messageId: string): Promise<null> {
  return backendFetch<null>(
    `/api/chats/${chatId}/messages/${messageId}`,
    request(requireAccessToken(), "DELETE"),
  );
}

export async function postForward(
  chatId: string,
  messageId: string,
  targetChatId: string,
): Promise<Message> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/messages/${messageId}/forward`,
    request(requireAccessToken(), "POST", { targetChatId }),
  );
  return toMessage(parse(messageListDtoSchema, [raw])[0]);
}

export async function postMarkRead(chatId: string, messageId?: string): Promise<ReadWatermark> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/read`,
    request(requireAccessToken(), "POST", messageId ? { messageId } : {}),
  );
  return toReadWatermark(parse(readWatermarkDtoSchema, raw));
}

export async function postUploadedMedia(chatId: string, formData: FormData): Promise<Message> {
  const raw = await backendFetch<unknown>(`/api/chats/${chatId}/messages/media/upload`, {
    cache: "no-store" as const,
    token: requireAccessToken(),
    method: "POST",
    body: formData,
  });
  return toMessage(parse(messageListDtoSchema, [raw])[0]);
}

export async function getDraft(chatId: string): Promise<MessageDraft | null> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/draft`,
    request(requireAccessToken()),
  );
  if (raw === null) return null;
  const dto = parse(draftDtoSchema, raw);
  return { body: dto.body, updatedAt: dto.updatedAt };
}

export async function saveDraft(chatId: string, body: string): Promise<MessageDraft> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/draft`,
    request(requireAccessToken(), "PUT", { body }),
  );
  const dto = parse(draftDtoSchema, raw);
  return { body: dto.body, updatedAt: dto.updatedAt };
}

export async function deleteDraft(chatId: string): Promise<void> {
  await backendFetchEnvelope<unknown>(
    `/api/chats/${chatId}/draft`,
    request(requireAccessToken(), "DELETE"),
  );
}

export async function pinMessage(
  chatId: string,
  messageId: string,
  durationSeconds: number,
): Promise<MessagePin> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/messages/${messageId}/pin`,
    request(requireAccessToken(), "POST", { durationSeconds }),
  );
  const dto = parse(pinDtoSchema, raw);
  return { messageId: dto.messageId, pinnedAt: dto.pinnedAt, expiresAt: dto.expiresAt };
}

export async function unpinMessage(chatId: string, messageId: string): Promise<void> {
  await backendFetchEnvelope<unknown>(
    `/api/chats/${chatId}/messages/${messageId}/pin`,
    request(requireAccessToken(), "DELETE"),
  );
}

export async function listPinnedMessages(chatId: string): Promise<Message[]> {
  const { data } = await backendFetchEnvelope<unknown>(
    `/api/chats/${chatId}/pins`,
    request(requireAccessToken()),
  );
  return parse(messageListDtoSchema, data ?? []).map(toMessage);
}

export async function fetchMentions(cursor?: string, limit = 30): Promise<MentionInboxPage> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor) query.set("cursor", cursor);
  const { data, meta } = await backendFetchEnvelope<unknown>(
    `/api/chats/mentions?${query.toString()}`,
    request(requireAccessToken()),
  );
  const inbox = parse(mentionInboxDtoSchema, data);
  const pagination = parse(paginationMetaDtoSchema, meta ?? { pagination: { nextCursor: null } });
  return {
    unreadCount: inbox.unreadCount,
    items: inbox.mentions.map(toMentionInboxItem),
    nextCursor: pagination.pagination.nextCursor,
  };
}

export async function postReadMention(mentionId: string): Promise<MentionReadResult> {
  const raw = await backendFetch<unknown>(
    `/api/chats/mentions/${mentionId}/read`,
    request(requireAccessToken(), "POST"),
  );
  const dto = parse(mentionReadDtoSchema, raw);
  return { id: dto.id, readAt: dto.readAt };
}

export async function postReadMentions(mentionIds: string[]): Promise<number> {
  const raw = await backendFetch<unknown>(
    "/api/chats/mentions/read",
    request(requireAccessToken(), "POST", { mentionIds }),
  );
  return parse(mentionMarkReadDtoSchema, raw).marked;
}
