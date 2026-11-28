"use client";

import { useEffect } from "react";

import { setSocketTransport } from "@/shared/client/socket";

import { markReadAction } from "../actions/chats";

import { useChatStore } from "./chat-store";
import { createPollingTransport } from "./polling-transport";

export function ChatSyncProvider({ children }: { children: React.ReactNode }) {
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);

  useEffect(() => {
    const transport = createPollingTransport();
    setSocketTransport(transport);
    transport.connect();
    const onFocus = () => {
      void transport.pollNow().then(async () => {
        const activeId = useChatStore.getState().selectedChatRoom?.id;
        if (!activeId) return;
        const messages = useChatStore.getState().getMessages(activeId);
        const result = await markReadAction({ chatId: activeId, messageId: messages.at(-1)?.id });
        if (result.ok) useChatStore.getState().setWatermark(result.data);
      });
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      transport.disconnect();
      setSocketTransport(createPollingTransport());
    };
  }, [chatId]);

  return <>{children}</>;
}
