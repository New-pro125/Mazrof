"use client";

import { useEffect } from "react";

import { Message } from "@/components/Chats/Message/Message";
import { VoiceMessage } from "@/components/Chats/Message/VoiceMessage";
import { isTombstone, useChatActions, useChatStore, useMessages } from "@/features/chat";
import { useSession } from "@/shared/client/session";

import { MessageCreatedAt } from "./Message/MessageCreatedAt";
import MessageFile from "./Message/MessageFile";
import { MessageImage } from "./Message/MessageImage";
import { MessageText } from "./Message/MessageText";
import { MessageVideo } from "./Message/MessageVideo";
import { presentationalFields } from "./message-presentation";

type ChatLayoutProps = {
  highlightedMessageId?: string | null;
};

function ChatLayout({ highlightedMessageId = null }: ChatLayoutProps) {
  const session = useSession();
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);
  const cursor = useChatStore((state) => (chatId ? (state.cursorByChat[chatId] ?? null) : null));
  const messages = useMessages(chatId ?? undefined);
  const { loadOlder } = useChatActions();

  useEffect(() => {
    if (!highlightedMessageId) return;
    document.getElementById(`message-${highlightedMessageId}`)?.scrollIntoView({ block: "center" });
  }, [highlightedMessageId, messages]);

  return (
    <div className="mb-60 max-h-[85vh] w-full overflow-y-scroll px-5 transition-all duration-300 ease-in scrollbar scrollbar-track-transparent scrollbar-thumb-[rgba(0,0,0,0.35)]">
      {chatId && cursor && (
        <button
          type="button"
          className="p-2 text-sm text-blue-500"
          onClick={() => void loadOlder(chatId)}
        >
          Load older messages
        </button>
      )}
      {messages.map((message) => (
        <div
          id={`message-${message.id}`}
          data-testid={`message-row-${message.id}`}
          data-message-id={message.id}
          className={`container ${
            message.senderId === session?.id ? "ml-auto" : "mr-auto"
          } ${message.id === highlightedMessageId ? "ring-2 ring-blue-500" : ""} w-1/2 px-5 lg:w-1/3`}
          key={message.id}
        >
          {isTombstone(message) ? (
            <p className="text-sm text-gray-400">Deleted message</p>
          ) : (
            <Message
              message={{ id: message.id, chatId: message.chatId, ...presentationalFields(message) }}
            >
              <MessageImage />
              <MessageVideo />
              <VoiceMessage />
              <MessageFile />
              <MessageText />
              <MessageCreatedAt />
            </Message>
          )}
        </div>
      ))}
    </div>
  );
}

export default ChatLayout;
