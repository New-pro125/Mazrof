"use client";

import { useCallback, useEffect } from "react";

import { useSession } from "@/shared/client/session";
import { toast } from "@/shared/client/use-toast";
import type { ActionResult } from "@/shared/lib/action-result";
import type { SessionUser } from "@/shared/lib/session";

import {
  deleteMessageAction,
  editMessageAction,
  forwardMessageAction,
  listChatsAction,
  listMessagesAction,
  listPinnedMessagesAction,
  markReadAction,
  pinMessageAction,
  unpinMessageAction,
} from "../actions/chats";
import type { Chat, Message, MessagePin, Paged, ReadWatermark } from "../domain/chat";

import { useChatStore } from "./chat-store";
import type { MediaUploadMetadata } from "./media";
import { getChatSocket, type PollingTransport } from "./polling-transport";
import { handleChatUnauthorized, isUnauthorizedResult } from "./session-expiry";

export { chatIdDtoSchema } from "../contract/chat.dto";
export { sendMessageAction } from "../actions/chats";

export function useChats(): Chat[] {
  const chats = useChatStore((state) => state.chats);
  useEffect(() => {
    void listChatsAction().then((result) => {
      if (!result) return;
      if (result.ok) useChatStore.getState().setChats(result.data);
      else if (isUnauthorizedResult(result)) void handleChatUnauthorized();
    });
  }, []);
  return chats;
}

const EMPTY_MESSAGES: Message[] = [];

export function useMessages(chatId?: string): Message[] {
  return useChatStore((state) =>
    chatId ? (state.messagesByChat[chatId] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES,
  );
}

function optimisticMessage(chatId: string, body: string, senderId: string): Message {
  const clientId = `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return {
    id: clientId,
    clientId,
    chatId,
    senderId,
    type: "text",
    body,
    replyToMessageId: null,
    forwardedFromChatId: null,
    forwardedFromMessageId: null,
    forwardedFromTitle: null,
    editedAt: null,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    readAt: null,
    pinnedAt: null,
    pinExpiresAt: null,
    media: null,
    mentions: [],
  };
}

export function useChatActions(session?: SessionUser | null) {
  const contextSession = useSession();
  const viewer = session ?? contextSession;

  const sendMessage = useCallback(
    async (chatId: string, body: string): Promise<void> => {
      const message = optimisticMessage(chatId, body, viewer?.id ?? "");
      useChatStore.getState().upsertMessage(chatId, message);
      getChatSocket().emit("message:sent", {
        chatId,
        body,
        senderId: message.senderId,
        clientId: message.clientId as string,
      });
    },
    [viewer?.id],
  );

  const sendMediaMessage = useCallback(
    async (
      chatId: string,
      file: File,
      metadata?: MediaUploadMetadata,
      previewUrl?: string,
    ): Promise<void> => {
      const transport = getChatSocket() as Partial<PollingTransport>;
      if (typeof transport.sendMedia !== "function") {
        toast({
          title: "Upload failed",
          description: "Chat sync unavailable. Please reload and try again.",
          variant: "destructive",
        });
        return;
      }
      await transport.sendMedia({
        chatId,
        senderId: viewer?.id ?? "",
        file,
        previewUrl,
        metadata,
      });
    },
    [viewer?.id],
  );

  const loadOlder = useCallback(async (chatId: string) => {
    const cursor = useChatStore.getState().cursorByChat[chatId];
    if (!cursor) return;
    const result: { ok: boolean; data?: Paged<Message> } = await listMessagesAction({
      chatId,
      cursor,
    });
    if (result.ok && result.data) {
      useChatStore.getState().prependMessages(chatId, result.data.items);
      useChatStore.getState().setCursor(chatId, result.data.nextCursor);
    } else if (isUnauthorizedResult(result)) void handleChatUnauthorized();
  }, []);

  const markRead = useCallback(
    async (chatId: string, messageId?: string): Promise<ActionResult<ReadWatermark>> => {
      const result = await markReadAction({ chatId, messageId });
      if (result.ok) useChatStore.getState().setWatermark(result.data);
      else if (isUnauthorizedResult(result)) void handleChatUnauthorized();
      return result;
    },
    [],
  );

  const editMessage = useCallback(
    async (chatId: string, messageId: string, body: string): Promise<ActionResult<Message>> => {
      const result = await editMessageAction({ chatId, messageId, body });
      if (result.ok) useChatStore.getState().upsertMessage(chatId, result.data);
      else if (isUnauthorizedResult(result)) void handleChatUnauthorized();
      return result;
    },
    [],
  );

  const deleteMessage = useCallback(
    async (chatId: string, messageId: string): Promise<ActionResult<null>> => {
      const result = await deleteMessageAction({ chatId, messageId });
      if (result.ok) {
        const message = useChatStore
          .getState()
          .getMessages(chatId)
          .find((m) => m.id === messageId);
        if (message) {
          useChatStore
            .getState()
            .upsertMessage(chatId, { ...message, body: null, deletedAt: new Date().toISOString() });
        }
      } else if (isUnauthorizedResult(result)) void handleChatUnauthorized();
      return result;
    },
    [],
  );

  const forwardMessage = useCallback(
    async (
      chatId: string,
      messageId: string,
      targetChatId: string,
    ): Promise<ActionResult<Message>> => {
      const result = await forwardMessageAction({ chatId, messageId, targetChatId });
      if (result.ok) useChatStore.getState().upsertMessage(result.data.chatId, result.data);
      else if (isUnauthorizedResult(result)) void handleChatUnauthorized();
      return result;
    },
    [],
  );

  const applyPinnedMessages = useCallback((chatId: string, pinned: Message[]) => {
    const store = useChatStore.getState();
    const byId = new Map(pinned.map((message) => [message.id, message]));

    for (const message of store.getMessages(chatId)) {
      const pinnedMessage = byId.get(message.id);
      store.upsertMessage(chatId, {
        ...message,
        pinnedAt: pinnedMessage?.pinnedAt ?? null,
        pinExpiresAt: pinnedMessage?.pinExpiresAt ?? null,
      });
    }
    for (const message of pinned) store.upsertMessage(chatId, message);
    store.setPinnedMessages(chatId, pinned);
  }, []);

  const refreshPinnedMessages = useCallback(
    async (chatId: string): Promise<ActionResult<Message[]>> => {
      const result = await listPinnedMessagesAction({ chatId });
      if (result.ok) applyPinnedMessages(chatId, result.data);
      else if (isUnauthorizedResult(result)) void handleChatUnauthorized();
      return result;
    },
    [applyPinnedMessages],
  );

  const pinMessage = useCallback(
    async (
      chatId: string,
      messageId: string,
      durationSeconds: number,
    ): Promise<ActionResult<MessagePin>> => {
      const result = await pinMessageAction({ chatId, messageId, durationSeconds });
      if (result.ok) {
        const store = useChatStore.getState();
        const message = store.getMessages(chatId).find((item) => item.id === messageId);
        if (message) {
          const pinned = {
            ...message,
            pinnedAt: result.data.pinnedAt,
            pinExpiresAt: result.data.expiresAt,
          };
          const current = store.pinnedByChat[chatId] ?? [];
          const next = [pinned, ...current.filter((item) => item.id !== messageId)].sort((a, b) =>
            (b.pinnedAt ?? "").localeCompare(a.pinnedAt ?? ""),
          );
          store.upsertMessage(chatId, pinned);
          store.setPinnedMessages(chatId, next);
        }
        await refreshPinnedMessages(chatId);
      } else if (isUnauthorizedResult(result)) {
        void handleChatUnauthorized();
      }
      return result;
    },
    [refreshPinnedMessages],
  );

  const unpinMessage = useCallback(
    async (chatId: string, messageId: string): Promise<ActionResult<void>> => {
      const result = await unpinMessageAction({ chatId, messageId });
      if (result.ok) {
        const store = useChatStore.getState();
        const message = store.getMessages(chatId).find((item) => item.id === messageId);
        if (message) {
          store.upsertMessage(chatId, { ...message, pinnedAt: null, pinExpiresAt: null });
        }
        store.setPinnedMessages(
          chatId,
          (store.pinnedByChat[chatId] ?? []).filter((item) => item.id !== messageId),
        );
        await refreshPinnedMessages(chatId);
      } else if (isUnauthorizedResult(result)) {
        void handleChatUnauthorized();
      }
      return result;
    },
    [refreshPinnedMessages],
  );

  return {
    sendMessage,
    sendMediaMessage,
    loadOlder,
    markRead,
    editMessage,
    deleteMessage,
    forwardMessage,
    refreshPinnedMessages,
    pinMessage,
    unpinMessage,
  };
}
