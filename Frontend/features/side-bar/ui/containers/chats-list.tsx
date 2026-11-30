"use client";

import { displayNameFor, isTombstone, useChatStore, useChats } from "@/features/chat";
import { useSession } from "@/shared/client/session";
import { GeneratedAvatar } from "@/shared/ui/generated-avatar";

export function ChatList() {
  const chats = useChats();
  const session = useSession();
  const setSelectedChat = useChatStore((state) => state.setSelectedChat);
  const messagesByChat = useChatStore((state) => state.messagesByChat);

  return (
    <div className="custom-scrollbar max-h-screen space-y-4 overflow-y-auto p-2">
      {chats.map((chat) => {
        const messages = messagesByChat[chat.id] ?? [];
        const preview = messages.at(-1);
        return (
          <div
            key={chat.id}
            data-test="chatList-chat"
            className="flex cursor-pointer items-center rounded-lg bg-[#f3f3f3] p-3 shadow-sm hover:bg-[#e9e9e9] dark:bg-[#212121] dark:hover:bg-[#3b3b3b]"
            onClick={() => setSelectedChat(chat)}
          >
            <div className="rounded-full object-cover" data-test="chatList-chat-avatar">
              <GeneratedAvatar name={displayNameFor(chat, session?.id ?? "")} />
            </div>
            <div className="ml-4 flex-grow">
              <div className="flex items-center justify-between">
                <h3
                  className="text-lg font-semibold text-black dark:text-white"
                  data-test="chatList-chat-name"
                >
                  {displayNameFor(chat, session?.id ?? "")}
                </h3>
                <span
                  className="text-xs text-gray-400 dark:text-gray-500"
                  data-test="chatList-chat-lastSeen"
                >
                  {chat.updatedAt}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <p
                  className="max-w-36 truncate text-sm text-gray-400 dark:text-gray-400"
                  data-test="chatList-chat-lastMessage"
                >
                  {preview ? (isTombstone(preview) ? "Deleted message" : preview.body) : ""}
                </p>
                <div className="flex min-w-7 items-center space-x-1">
                  {chat.unreadCount > 0 ? (
                    <span
                      className="ml-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#04be2d] text-xs font-semibold text-white dark:bg-blue-500 dark:text-white"
                      data-test="chatList-chat-unReadCount"
                    >
                      {chat.unreadCount}
                    </span>
                  ) : (
                    <span data-test="chatList-chat-lastMessageStatus">✔️</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
