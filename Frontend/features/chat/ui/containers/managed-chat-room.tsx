"use client";

import { useEffect } from "react";

import { useSession } from "@/shared/client/session";

import { useChatStore } from "../../client/chat-store";
import { useManagedChats } from "../../client/managed-chats";
import { useChatSearch } from "../../client/use-chat-search";
import { displayNameFor, type Chat } from "../../domain/chat";
import type { ManagedChatViewerRole } from "../../domain/managed-chat";
import { ChatSearchResults } from "../components/chat-search-results";

import { ChatLayout } from "./chat-layout";
import type { ManagedChatMenuSlot } from "./chat-room";
import { InfoChatBar } from "./info-chat-bar";
import { UploadingAlert } from "./input-message/uploading-alert";
import { ManagedComposer } from "./managed-composer";

type Props = {
  chatType: "group" | "channel";
  groupMenu?: ManagedChatMenuSlot;
  channelMenu?: ManagedChatMenuSlot;
};

export function ManagedChatRoom({ chatType, groupMenu, channelMenu }: Props) {
  const chat = useChatStore((state) => state.selectedChatRoom) as Chat | null;
  const session = useSession();
  const { members } = useManagedChats(chat?.id);
  const search = useChatSearch(chat?.id ?? "");
  const showSearch = search.status !== "idle";
  const { highlightedMessageId, clearHighlight } = search;

  useEffect(() => {
    if (!highlightedMessageId) return;
    const timer = window.setTimeout(() => clearHighlight(), 1500);
    return () => window.clearTimeout(timer);
  }, [highlightedMessageId, clearHighlight]);

  if (!chat) return <div>Loading...</div>;

  const viewerRole: ManagedChatViewerRole =
    members.find((member) => member.userId === session?.id)?.role ?? "none";

  return (
    <div>
      <InfoChatBar
        name={displayNameFor(chat, session?.id ?? "")}
        chatType={chatType}
        search={{
          value: search.query,
          onChange: search.setQuery,
          onSubmit: () => void search.submit(),
          onClose: search.close,
          busy: search.status === "loading",
        }}
      >
        {chatType === "group"
          ? groupMenu?.({ chatId: chat.id, role: viewerRole })
          : channelMenu?.({ chatId: chat.id, role: viewerRole })}
      </InfoChatBar>
      <UploadingAlert />
      {showSearch ? (
        <ChatSearchResults
          results={search.results}
          nextCursor={search.nextCursor}
          status={search.status}
          error={search.error}
          outsideLoadedIds={search.outsideLoadedIds}
          participants={chat.participants}
          viewerId={session?.id ?? ""}
          onLoadMore={() => void search.loadMore()}
          onSelect={search.jumpTo}
        />
      ) : (
        <ChatLayout highlightedMessageId={search.highlightedMessageId} />
      )}
      <ManagedComposer chatId={chat.id} chatType={chatType} viewerRole={viewerRole} />
    </div>
  );
}
