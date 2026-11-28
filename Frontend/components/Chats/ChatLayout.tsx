"use client";

import { Message } from "@/components/Chats/Message/Message";
import { MessageCreatedAt } from "./Message/MessageCreatedAt";
import MessageFile from "./Message/MessageFile";
import { MessageImage } from "./Message/MessageImage";
import { MessageText } from "./Message/MessageText";
import { MessageVideo } from "./Message/MessageVideo";
import { VoiceMessage } from "@/components/Chats/Message/VoiceMessage";
import { isTombstone, useChatActions, useChatStore, useMessages } from "@/features/chat";
import { useSession } from "@/shared/client/session";
import type { MessageType } from "@/types/Message";

function presentationalFields(message: {
  body: string | null;
  createdAt: string;
  media: {
    kind: string;
    sizeBytes: number;
    caption: string | null;
    downloadUrl: string;
  } | null;
}): MessageType {
  const base: MessageType = {
    text: message.body ?? "",
    createdAt: message.createdAt,
    type: "message",
  };
  const media = message.media;
  if (!media) return base;

  const name = media.caption ?? "file";
  const size = `${media.sizeBytes} bytes`;
  if (media.kind === "image" || media.kind === "sticker" || media.kind === "gif") {
    return { ...base, imageUrl: [media.downloadUrl], name, size };
  }
  if (media.kind === "video") return { ...base, videoUrl: [media.downloadUrl], name, size };
  if (media.kind === "voice_note") return { ...base, audioUrl: media.downloadUrl, name, size };
  return { ...base, documentUrl: media.downloadUrl, name, size };
}

function ChatLayout() {
  const session = useSession();
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);
  const cursor = useChatStore((state) => (chatId ? state.cursorByChat[chatId] ?? null : null));
  const messages = useMessages(chatId ?? undefined);
  const { loadOlder } = useChatActions();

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
          className={`container ${
            message.senderId === session?.id ? "ml-auto" : "mr-auto"
          } w-1/2 px-5 lg:w-1/3`}
          key={message.id}
        >
          {isTombstone(message) ? (
            <p className="text-sm text-gray-400">Deleted message</p>
          ) : (
            <Message message={{ id: message.id, chatId: message.chatId, ...presentationalFields(message) }}>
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
