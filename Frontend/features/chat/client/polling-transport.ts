"use client";

import { getSocket, type ChatSocketEvents, type SocketTransport } from "@/shared/client/socket";
import { toast } from "@/shared/client/use-toast";
import type { ActionResult } from "@/shared/lib/action-result";

import {
  listChatsAction,
  listMessagesAction,
  markReadAction,
  sendMediaMessageAction,
  sendMessageAction,
} from "../actions/chats";
import { mergeMessages, type Message } from "../domain/chat";

import { useChatStore } from "./chat-store";
import { buildMediaFormData, optimisticMediaMessage, type MediaUploadMetadata } from "./media";
import { handleChatUnauthorized, isUnauthorizedResult } from "./session-expiry";

export type MediaSendInput = {
  chatId: string;
  senderId: string;
  file: File;
  previewUrl?: string;
  metadata?: MediaUploadMetadata;
};

export type PollingTransport = SocketTransport & {
  pollNow: () => Promise<void>;
  pollChatNow: () => Promise<void>;
  pollListNow: () => Promise<void>;
  sendMedia: (input: MediaSendInput) => Promise<void>;
};

export function createPollingTransport(
  options: {
    chatIntervalMs?: number;
    listIntervalMs?: number;
  } = {},
): PollingTransport {
  const listeners = new Map<"message:receive", Set<(payload: Message) => void>>();
  const chatTimer = options.chatIntervalMs ?? 5000;
  const listTimer = options.listIntervalMs ?? 15000;
  let chatHandle: ReturnType<typeof setInterval> | null = null;
  let listHandle: ReturnType<typeof setInterval> | null = null;
  let chatPolling = false;
  let listPolling = false;

  const notify = (message: Message) => {
    for (const handler of listeners.get("message:receive") ?? []) handler(message);
  };

  const settleSend = (
    chatId: string,
    clientId: string,
    result: ActionResult<Message>,
    toastOnFailure = false,
  ) => {
    if ("error" in result) {
      for (const message of useChatStore.getState().getMessages(chatId)) {
        if (message.clientId === clientId) {
          useChatStore.getState().removeMessage(chatId, message.id);
        }
      }
      if (isUnauthorizedResult(result)) void handleChatUnauthorized();
      else if (toastOnFailure) {
        toast({
          title: "Upload failed",
          description: result.error.message,
          variant: "destructive",
        });
      }
      return;
    }

    const message: Message = { ...result.data, clientId };
    useChatStore.getState().upsertMessage(chatId, message);
    notify(message);
  };

  const pollChat = async (refreshList: boolean) => {
    if (chatPolling) return;
    chatPolling = true;
    try {
      const chatId = useChatStore.getState().selectedChatRoom?.id;
      if (!chatId) return;
      const result = await listMessagesAction({ chatId });
      if (!result.ok) {
        if (isUnauthorizedResult(result)) void handleChatUnauthorized();
        return;
      }
      const previous = useChatStore.getState().getMessages(chatId);
      const hadHistory = previous.length > 0;
      const merged = mergeMessages(previous, result.data.items);
      useChatStore.getState().setMessages(chatId, merged);
      // Keep an older-page cursor established by loadOlder; a poll only refreshes page 1.
      if (useChatStore.getState().cursorByChat[chatId] == null) {
        useChatStore.getState().setCursor(chatId, result.data.nextCursor);
      }
      // Optimistic messages carry client-only ids; mark-read needs a backend message id.
      const lastSynced = [...merged].reverse().find((message) => message.id !== message.clientId);
      const markResult = await markReadAction(
        lastSynced ? { chatId, messageId: lastSynced.id } : { chatId },
      );
      if (markResult.ok) {
        useChatStore.getState().setWatermark(markResult.data);
        if (refreshList) void pollListNow();
      } else if (isUnauthorizedResult(markResult)) {
        void handleChatUnauthorized();
      }
      if (!hadHistory) return;
      const before = new Map(previous.map((message) => [message.id, message]));
      for (const message of merged) {
        const old = before.get(message.id);
        if (
          !old ||
          old.editedAt !== message.editedAt ||
          old.deletedAt !== message.deletedAt ||
          old.readAt !== message.readAt
        ) {
          notify(message);
        }
      }
    } finally {
      chatPolling = false;
    }
  };

  const pollListNow = async () => {
    if (listPolling) return;
    listPolling = true;
    try {
      const result = await listChatsAction();
      if (result.ok) useChatStore.getState().setChats(result.data);
      else if (isUnauthorizedResult(result)) void handleChatUnauthorized();
    } finally {
      listPolling = false;
    }
  };

  const pollChatNow = async () => {
    await pollChat(true);
  };

  const pollNow = async () => {
    await pollChat(false);
    await pollListNow();
  };

  return {
    connect: () => {
      if (!chatHandle) chatHandle = setInterval(() => void pollChatNow(), chatTimer);
      if (!listHandle) listHandle = setInterval(() => void pollListNow(), listTimer);
    },
    disconnect: () => {
      if (chatHandle) clearInterval(chatHandle);
      if (listHandle) clearInterval(listHandle);
      chatHandle = null;
      listHandle = null;
    },
    emit: (event, payload) => {
      if (event !== "message:sent") return;
      const sent = payload as ChatSocketEvents["message:sent"];
      void sendMessageAction({ chatId: sent.chatId, body: sent.body }).then((result) => {
        if (!result) return;
        settleSend(sent.chatId, sent.clientId, result);
      });
    },
    sendMedia: async (input) => {
      const optimistic = optimisticMediaMessage({
        chatId: input.chatId,
        senderId: input.senderId,
        file: input.file,
        previewUrl: input.previewUrl,
        metadata: input.metadata,
      });
      useChatStore.getState().upsertMessage(input.chatId, optimistic);

      let result: ActionResult<Message>;
      try {
        const formData = buildMediaFormData(input.file, input.metadata);
        result = await sendMediaMessageAction(input.chatId, formData);
      } catch (error) {
        result = {
          ok: false,
          error: {
            code: "VALIDATION",
            message: error instanceof Error ? error.message : "Upload failed",
          },
        };
      }
      settleSend(input.chatId, optimistic.clientId as string, result, true);
    },
    on: (event, handler) => {
      if (event !== "message:receive") return () => undefined;
      const set = listeners.get(event) ?? new Set();
      const listener = handler as (payload: Message) => void;
      set.add(listener);
      listeners.set(event, set);
      return () => set.delete(listener);
    },
    pollNow,
    pollChatNow,
    pollListNow,
  };
}

export function getChatSocket(): PollingTransport {
  return getSocket() as PollingTransport;
}
