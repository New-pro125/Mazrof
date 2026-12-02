"use client";

import { create } from "zustand";

import { mergeMessages, type Chat, type Message, type ReadWatermark } from "../domain/chat";

type ChatStore = {
  chats: Chat[];
  selectedChatRoom: Chat | null;
  previousChatRoom: Chat | null;
  messagesByChat: Record<string, Message[]>;
  pinnedByChat: Record<string, Message[]>;
  cursorByChat: Record<string, string | null>;
  watermarkByChat: Record<string, ReadWatermark>;
  focusMessageByChat: Record<string, string | null>;
  setChats: (chats: Chat[]) => void;
  setSelectedChat: (chat: Chat | null) => void;
  removeChat: (chatId: string) => void;
  setMessages: (chatId: string, messages: Message[]) => void;
  setPinnedMessages: (chatId: string, messages: Message[]) => void;
  prependMessages: (chatId: string, older: Message[]) => void;
  upsertMessage: (chatId: string, message: Message) => void;
  removeMessage: (chatId: string, messageId: string) => void;
  setCursor: (chatId: string, cursor: string | null) => void;
  setWatermark: (watermark: ReadWatermark) => void;
  requestMessageFocus: (chatId: string, messageId: string) => void;
  clearMessageFocus: (chatId: string) => void;
  getChat: (chatId: string) => Chat | undefined;
  getMessages: (chatId: string) => Message[];
};

export const useChatStore = create<ChatStore>((set, get) => ({
  chats: [],
  selectedChatRoom: null,
  previousChatRoom: null,
  messagesByChat: {},
  pinnedByChat: {},
  cursorByChat: {},
  watermarkByChat: {},
  focusMessageByChat: {},
  setChats: (chats) => set({ chats }),
  setSelectedChat: (chat) =>
    set((state) => ({ previousChatRoom: state.selectedChatRoom, selectedChatRoom: chat })),
  removeChat: (chatId) =>
    set((state) => {
      const messagesByChat = { ...state.messagesByChat };
      const pinnedByChat = { ...state.pinnedByChat };
      const cursorByChat = { ...state.cursorByChat };
      const watermarkByChat = { ...state.watermarkByChat };
      const focusMessageByChat = { ...state.focusMessageByChat };
      delete messagesByChat[chatId];
      delete pinnedByChat[chatId];
      delete cursorByChat[chatId];
      delete watermarkByChat[chatId];
      delete focusMessageByChat[chatId];
      return {
        chats: state.chats.filter((chat) => chat.id !== chatId),
        selectedChatRoom: state.selectedChatRoom?.id === chatId ? null : state.selectedChatRoom,
        previousChatRoom: state.previousChatRoom?.id === chatId ? null : state.previousChatRoom,
        messagesByChat,
        pinnedByChat,
        cursorByChat,
        watermarkByChat,
        focusMessageByChat,
      };
    }),
  setMessages: (chatId, messages) =>
    set((state) => ({
      messagesByChat: { ...state.messagesByChat, [chatId]: mergeMessages([], messages) },
    })),
  setPinnedMessages: (chatId, messages) =>
    set((state) => ({
      pinnedByChat: { ...state.pinnedByChat, [chatId]: messages },
    })),
  prependMessages: (chatId, older) =>
    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: mergeMessages(state.messagesByChat[chatId] ?? [], older),
      },
    })),
  upsertMessage: (chatId, message) =>
    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: mergeMessages(state.messagesByChat[chatId] ?? [], [message]),
      },
    })),
  removeMessage: (chatId, messageId) =>
    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: (state.messagesByChat[chatId] ?? []).filter((m) => m.id !== messageId),
      },
    })),
  setCursor: (chatId, cursor) =>
    set((state) => ({ cursorByChat: { ...state.cursorByChat, [chatId]: cursor } })),
  setWatermark: (watermark) =>
    set((state) => ({
      watermarkByChat: { ...state.watermarkByChat, [watermark.chatId]: watermark },
    })),
  requestMessageFocus: (chatId, messageId) =>
    set((state) => ({
      focusMessageByChat: { ...state.focusMessageByChat, [chatId]: messageId },
    })),
  clearMessageFocus: (chatId) =>
    set((state) => ({
      focusMessageByChat: { ...state.focusMessageByChat, [chatId]: null },
    })),
  getChat: (chatId) => get().chats.find((chat) => chat.id === chatId),
  getMessages: (chatId) => get().messagesByChat[chatId] ?? [],
}));
