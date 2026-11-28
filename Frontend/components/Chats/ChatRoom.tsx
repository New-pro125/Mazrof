"use client";

import { useEffect } from "react";

import PersonalChat from "@/components/PersonalChats/PersonalChat";
import { useChatActions, useChatStore } from "@/features/chat";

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
      {selected && selected.type !== "direct" && (
        <div className="p-4 text-center text-gray-500 dark:text-gray-400">
          This chat type is not available yet.
        </div>
      )}
    </div>
  );
}

export default ChatRoom;
