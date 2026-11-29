"use client";

import type { ChatParticipant, Message } from "../../domain/chat";
import { presentationalFields, type ChatSearchStatus } from "../../domain/message-presentation";

type ChatSearchResultsProps = {
  results: Message[];
  nextCursor: string | null;
  status: ChatSearchStatus;
  error: string | null;
  outsideLoadedIds: string[];
  participants: ChatParticipant[];
  viewerId: string;
  onLoadMore: () => void;
  onSelect: (messageId: string) => void;
};

export function ChatSearchResults({
  results,
  nextCursor,
  status,
  error,
  outsideLoadedIds,
  participants,
  onLoadMore,
  onSelect,
}: ChatSearchResultsProps) {
  if (status === "ready" && results.length === 0) {
    return (
      <div className="p-4 text-center text-gray-500 dark:text-gray-400">No messages found.</div>
    );
  }

  return (
    <div className="max-h-[75vh] w-full overflow-y-scroll px-5">
      {status === "error" && (
        <p className="p-2 text-sm text-red-600" role="alert">
          {error ?? "Search failed. Please try again."}
        </p>
      )}
      {status === "loading" && <p className="p-2 text-sm text-gray-500">Searching…</p>}
      <ul data-testid="chat-search-results">
        {results.map((message) => {
          const sender = participants.find(
            (participant) => participant.userId === message.senderId,
          );
          const fields = presentationalFields(message);
          const preview = fields.text || fields.name || "";
          return (
            <li className="border-b border-gray-200 py-3 dark:border-slate-800" key={message.id}>
              <button
                type="button"
                className="w-full text-left"
                onClick={() => onSelect(message.id)}
              >
                <span className="block text-xs text-gray-500">
                  {sender?.displayName ?? message.senderId}
                </span>
                <span className="block text-sm">{preview}</span>
                <span className="block text-xs text-gray-400">{message.createdAt}</span>
              </button>
              {outsideLoadedIds.includes(message.id) && (
                <p className="text-xs text-amber-600">Outside loaded history.</p>
              )}
            </li>
          );
        })}
      </ul>
      {nextCursor && (
        <button
          type="button"
          className="p-2 text-sm text-blue-500 disabled:opacity-50"
          disabled={status === "loading"}
          onClick={onLoadMore}
        >
          Load more results
        </button>
      )}
      {!nextCursor && results.length > 0 && (
        <p className="p-2 text-xs text-gray-400">End of results.</p>
      )}
    </div>
  );
}
