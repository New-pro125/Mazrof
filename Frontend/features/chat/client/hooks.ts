"use client";

import { useCallback, useEffect } from "react";

import { useSession } from "@/shared/client/session";
import type { ActionResult } from "@/shared/lib/action-result";
import type { SessionUser } from "@/shared/lib/session";

import {
  deleteMessageAction,
  editMessageAction,
  forwardMessageAction,
  listChatsAction,
  listMessagesAction,
  markReadAction,
  sendMessageAction,
} from "../actions/chats";
import type { Chat, Message, Paged, ReadWatermark } from "../domain/chat";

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
    async (chatId: string, body: string): Promise<ActionResult<Message>> => {
      const message = optimisticMessage(chatId, body, viewer?.id ?? "");
      useChatStore.getState().upsertMessage(chatId, message);
      const result = await sendMessageAction({ chatId, body });
      if (!result.ok) {
        useChatStore.getState().removeMessage(chatId, message.id);
        return result;
      }
      useChatStore
        .getState()
        .upsertMessage(chatId, { ...result.data, clientId: message.clientId });
      return result;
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

  const markRead = useCallback(async (chatId: string, messageId?: string): Promise<ActionResult<ReadWatermark>> => {
    const result = await markReadAction({ chatId, messageId });
    if (result.ok) useChatStore.getState().setWatermark(result.data);
    return result;
  }, []);

  const editMessage = useCallback(
    async (chatId: string, messageId: string, body: string): Promise<ActionResult<Message>> => {
      const result = await editMessageAction({ chatId, messageId, body });
      if (result.ok) useChatStore.getState().upsertMessage(chatId, result.data);
      return result;
    },
    [],
  );

  const deleteMessage = useCallback(async (chatId: string, messageId: string): Promise<ActionResult<null>> => {
    const result = await deleteMessageAction({ chatId, messageId });
    if (result.ok) {
      const message = useChatStore.getState().getMessages(chatId).find((m) => m.id === messageId);
      if (message) {
        useChatStore
          .getState()
          .upsertMessage(chatId, { ...message, body: null, deletedAt: new Date().toISOString() });
      }
    }
    return result;
  }, []);

  const forwardMessage = useCallback(
    async (chatId: string, messageId: string, targetChatId: string): Promise<ActionResult<Message>> => {
      const result = await forwardMessageAction({ chatId, messageId, targetChatId });
      if (result.ok) useChatStore.getState().upsertMessage(result.data.chatId, result.data);
      return result;
    },
    [],
  );

  return { sendMessage, loadOlder, markRead, editMessage, deleteMessage, forwardMessage };
}
