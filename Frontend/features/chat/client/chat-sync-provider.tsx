"use client";

import { useEffect, useRef } from "react";

import { createDisconnectedTransport, setSocketTransport } from "@/shared/client/socket";

import { useChatStore } from "./chat-store";
import { createPollingTransport, type PollingTransport } from "./polling-transport";

export function ChatSyncProvider({ children }: { children: React.ReactNode }) {
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);
  const transportRef = useRef<PollingTransport | null>(null);

  useEffect(() => {
    const transport = createPollingTransport();
    transportRef.current = transport;
    setSocketTransport(transport);
    const onFocus = () => {
      void transport.pollNow();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      transport.disconnect();
      transportRef.current = null;
      setSocketTransport(createDisconnectedTransport());
    };
  }, []);

  useEffect(() => {
    const transport = transportRef.current;
    if (!transport) return;
    transport.disconnect();
    transport.connect();
    return () => transport.disconnect();
  }, [chatId]);

  return <>{children}</>;
}
