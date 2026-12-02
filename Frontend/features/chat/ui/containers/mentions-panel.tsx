"use client";

import dayjs from "dayjs";

import { useChatStore } from "../../client/chat-store";
import { useMentions } from "../../client/use-mentions";
import type { MentionInboxItem } from "../../domain/chat";

type MentionsPanelProps = {
  onBack?: () => void;
};

export function MentionsPanel({ onBack }: MentionsPanelProps) {
  const {
    mentions,
    unreadCount,
    nextCursor,
    status,
    error,
    loadMore,
    markOneRead,
    markLoadedRead,
  } = useMentions();
  const chats = useChatStore((state) => state.chats);
  const setSelectedChat = useChatStore((state) => state.setSelectedChat);
  const requestMessageFocus = useChatStore((state) => state.requestMessageFocus);
  const hasUnread = mentions.some((mention) => mention.readAt === null);

  const openMention = async (mention: MentionInboxItem) => {
    const result = await markOneRead(mention.id);
    if (!result.ok) return;

    const chat = chats.find((candidate) => candidate.id === mention.chatId);
    if (chat) setSelectedChat(chat);
    requestMessageFocus(mention.chatId, mention.messageId);
  };

  return (
    <section
      data-testid="mentions-panel"
      className="custom-scrollbar flex max-h-[calc(100vh-6rem)] flex-col gap-3 overflow-y-auto p-3"
    >
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white">Mentions</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">{unreadCount} unread</p>
        </div>
        {onBack ? (
          <button
            type="button"
            className="rounded-lg px-3 py-1 text-sm text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-[#2B2B2B]"
            onClick={onBack}
          >
            Back to chats
          </button>
        ) : null}
      </header>

      {status === "loading" && mentions.length === 0 ? (
        <p className="p-3 text-sm text-gray-500">Loading mentions...</p>
      ) : null}

      {status === "error" ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error ?? "Could not load mentions"}
        </p>
      ) : null}

      {status === "ready" && mentions.length === 0 ? (
        <p className="p-3 text-sm text-gray-500">No mentions yet</p>
      ) : null}

      {mentions.length > 0 ? (
        <ul className="space-y-2">
          {mentions.map((mention) => {
            const chat = chats.find((candidate) => candidate.id === mention.chatId);
            const chatLabel = chat?.title ?? "Chat";
            return (
              <li key={mention.id}>
                <button
                  type="button"
                  data-testid={`mention-${mention.id}`}
                  className="flex w-full flex-col gap-1 rounded-lg bg-[#f3f3f3] p-3 text-left shadow-sm hover:bg-[#e9e9e9] dark:bg-[#212121] dark:hover:bg-[#3b3b3b]"
                  onClick={() => void openMention(mention)}
                >
                  <span className="font-medium text-slate-800 dark:text-white">
                    {mention.mentionedBy.displayName}
                  </span>
                  <span className="text-sm text-gray-500 dark:text-gray-400">{chatLabel}</span>
                  <span className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                    <time dateTime={mention.createdAt}>
                      {dayjs(mention.createdAt).format("MMM D, HH:mm")}
                    </time>
                    <span className={mention.readAt ? "" : "font-semibold text-blue-600"}>
                      {mention.readAt ? "Read" : "Unread"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {nextCursor ? (
          <button
            type="button"
            className="rounded-lg bg-[#f3f3f3] px-3 py-2 text-sm text-slate-700 hover:bg-[#e9e9e9] dark:bg-[#212121] dark:text-gray-200 dark:hover:bg-[#3b3b3b]"
            onClick={() => void loadMore()}
          >
            Load more
          </button>
        ) : null}
        {hasUnread ? (
          <button
            type="button"
            className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700"
            onClick={() => void markLoadedRead()}
          >
            Mark all read
          </button>
        ) : null}
      </div>
    </section>
  );
}
