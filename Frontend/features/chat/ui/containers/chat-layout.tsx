"use client";

import { useEffect } from "react";

import { useSession } from "@/shared/client/session";

import { ReactPlayer } from "../../client/browser-ui";
import { useChatStore } from "../../client/chat-store";
import { useChatActions, useMessages } from "../../client/hooks";
import { isTombstone } from "../../domain/chat";
import { presentationalFields } from "../../domain/message-presentation";
import { MessageCreatedAt } from "../components/message/message-created-at";
import { MessageFile } from "../components/message/message-file";
import { MessageImage } from "../components/message/message-image";
import { MessageText } from "../components/message/message-text";
import { MessageVideo } from "../components/message/message-video";
import { VoiceMessage } from "../components/message/voice-message";
import { ChatMessage } from "../containers/message/message";
import { PinnedMessage } from "../containers/message/pinned-message";

type ChatLayoutProps = {
  highlightedMessageId?: string | null;
};

export function ChatLayout({ highlightedMessageId = null }: ChatLayoutProps) {
  const session = useSession();
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);
  const cursor = useChatStore((state) => (chatId ? (state.cursorByChat[chatId] ?? null) : null));
  const focusedMessageId = useChatStore((state) =>
    chatId ? (state.focusMessageByChat[chatId] ?? null) : null,
  );
  const clearMessageFocus = useChatStore((state) => state.clearMessageFocus);
  const messages = useMessages(chatId ?? undefined);
  const { loadOlder } = useChatActions();

  useEffect(() => {
    if (!highlightedMessageId) return;
    document.getElementById(`message-${highlightedMessageId}`)?.scrollIntoView({ block: "center" });
  }, [highlightedMessageId, messages]);

  useEffect(() => {
    if (!chatId || !focusedMessageId) return;
    const row = document.getElementById(`message-${focusedMessageId}`);
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    clearMessageFocus(chatId);
  }, [chatId, focusedMessageId, messages, clearMessageFocus]);

  const jumpToMessage = (messageId: string) => {
    document.getElementById(`message-${messageId}`)?.scrollIntoView({ block: "center" });
  };

  return (
    <>
      <PinnedMessage onJumpToMessage={jumpToMessage} />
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
        {messages.map((message) => {
          const view = presentationalFields(message);
          return (
            <div
              id={`message-${message.id}`}
              data-testid={`message-row-${message.id}`}
              data-message-id={message.id}
              className={`container ${message.senderId === session?.id ? "ml-auto" : "mr-auto"} ${
                message.id === highlightedMessageId || message.id === focusedMessageId
                  ? "ring-2 ring-blue-500"
                  : ""
              } w-1/2 px-5 lg:w-1/3`}
              key={message.id}
            >
              {isTombstone(message) ? (
                <p className="text-sm text-gray-400">Deleted message</p>
              ) : (
                <ChatMessage
                  message={{
                    id: message.id,
                    chatId: message.chatId,
                    pinnedAt: message.pinnedAt,
                    pinExpiresAt: message.pinExpiresAt,
                    ...view,
                  }}
                >
                  <MessageImage imageUrl={view.imageUrl} />
                  <MessageVideo videoUrl={view.videoUrl} VideoPlayer={ReactPlayer} />
                  <VoiceMessage audioUrl={view.audioUrl} />
                  <MessageFile documentUrl={view.documentUrl} name={view.name} size={view.size} />
                  <MessageText text={view.text} />
                  <MessageCreatedAt createdAt={view.createdAt} />
                </ChatMessage>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
