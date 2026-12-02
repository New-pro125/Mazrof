"use client";

import { useEffect } from "react";

import { Pin } from "lucide-react";

import { useChatStore } from "../../../client/chat-store";
import { useChatActions } from "../../../client/hooks";
import type { Message } from "../../../domain/chat";

type PinnedMessageProps = {
  onJumpToMessage?: (messageId: string) => void;
};

const EMPTY_PINS: Message[] = [];

function preview(message: Message): string {
  const body = message.body?.trim();
  if (body) return body;
  if (message.media?.caption) return message.media.caption;
  if (message.media) return message.media.kind.replace("_", " ");
  return "Attachment";
}

export function PinnedMessage({ onJumpToMessage }: PinnedMessageProps) {
  const { refreshPinnedMessages } = useChatActions();
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);
  const pinned = useChatStore((state) =>
    chatId ? (state.pinnedByChat[chatId] ?? EMPTY_PINS) : EMPTY_PINS,
  );

  useEffect(() => {
    if (!chatId) return;
    useChatStore.getState().setPinnedMessages(chatId, []);
    void refreshPinnedMessages(chatId);
  }, [chatId, refreshPinnedMessages]);

  if (pinned.length === 0) return null;

  const latest = pinned[0];
  const label = preview(latest);

  return (
    <div
      role="region"
      aria-label="Pinned messages"
      data-testid="pinned-messages-bar"
      className="mx-5 mb-2 border-b border-gray-200 pb-1 dark:border-slate-700"
    >
      <button
        type="button"
        data-testid="pinned-message-latest"
        onClick={() => onJumpToMessage?.(latest.id)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800"
      >
        <Pin className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
        <span className="shrink-0 text-sm font-semibold text-gray-900 dark:text-white">
          Pinned message
        </span>
        <span className="truncate text-sm text-gray-600 dark:text-gray-300">{label}</span>
        {pinned.length > 1 && (
          <span className="ml-auto shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-slate-700 dark:text-gray-200">
            {pinned.length}
          </span>
        )}
      </button>
    </div>
  );
}
