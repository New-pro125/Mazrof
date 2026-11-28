"use client";

import { useCallback, useEffect } from "react";

import { useSession } from "@/shared/client/session";
import { getSocket } from "@/shared/client/socket";
import type { SessionUser } from "@/shared/lib/session";

import { listChatsAction, listMessagesAction, markReadAction } from "../actions/chats";
import type { Chat, Message, Paged } from "../domain/chat";

import { useChatStore } from "./chat-store";

export function useChats(): Chat[] {
  const chats = useChatStore((state) => state.chats);
  useEffect(() => {
    void listChatsAction().then((result) => {
      if (result.ok) useChatStore.getState().setChats(result.data);
    });
  }, []);
  return chats;
}

const EMPTY_MESSAGES: Message[] = [];

export function useMessages(chatId?: string): Message[] {
  return useChatStore((state) =>
    chatId ? state.messagesByChat[chatId] ?? EMPTY_MESSAGES : EMPTY_MESSAGES,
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
    async (chatId: string, body: string) => {
      const message = optimisticMessage(chatId, body, viewer?.id ?? "");
      useChatStore.getState().upsertMessage(chatId, message);
      getSocket().emit("message:sent", {
        chatId,
        body,
        senderId: message.senderId,
        clientId: message.clientId as string,
      });
    },
    [viewer?.id],
  );

  const loadOlder = useCallback(async (chatId: string) => {
    const cursor = useChatStore.getState().cursorByChat[chatId];
    if (!cursor) return;
    const result: { ok: boolean; data?: Paged<Message> } = await listMessagesAction({ chatId, cursor });
    if (result.ok && result.data) {
      useChatStore.getState().prependMessages(chatId, result.data.items);
      useChatStore.getState().setCursor(chatId, result.data.nextCursor);
    }
  }, []);

  const markRead = useCallback(async (chatId: string, messageId?: string) => {
    const result = await markReadAction({ chatId, messageId });
    if (result.ok) useChatStore.getState().setWatermark(result.data);
  }, []);

  return { sendMessage, loadOlder, markRead };
}
