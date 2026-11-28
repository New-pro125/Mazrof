"use client";

import { useEffect } from "react";

import PersonalChat from "@/components/PersonalChats/PersonalChat";
import { useChatActions, useChatStore } from "@/features/chat";

import ManagedChatRoom from "./ManagedChatRoom";

function ChatRoom() {
  const selected = useChatStore((state) => state.selectedChatRoom);
  const { markRead } = useChatActions();

  useEffect(() => {
    if (!selected) return;
    const messages = useChatStore.getState().getMessages(selected.id);
    void markRead(selected.id, messages.at(-1)?.id);
  }, [selected?.id]);

  return (
    <div
      className={`bg-light dark:bg-dark relative ${
        !selected && "hidden"
      } min-h-screen flex-1 overflow-hidden md:block`}
    >
      {selected?.type === "direct" && <PersonalChat />}
      {selected?.type === "group" && <ManagedChatRoom chatType="group" />}
      {selected?.type === "channel" && <ManagedChatRoom chatType="channel" />}
    </div>
  );
}

export default ChatRoom;
