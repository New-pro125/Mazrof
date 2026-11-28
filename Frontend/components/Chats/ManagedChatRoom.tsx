"use client";

import { useEffect } from "react";

import ChannelDropDownMenu from "@/components/Channels/ChannelDropDownMenu";
import ChatLayout from "@/components/Chats/ChatLayout";
import ChatSearchResults from "@/components/Chats/ChatSearchResults";
import InfoChatBar from "@/components/Chats/InfoChatBar";
import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import GroupDropDownMenu from "@/components/Groups/GroupDropDownMenu";
import { displayNameFor, useChatStore, useManagedChats, type Chat } from "@/features/chat";
import { useChatSearch } from "@/features/chat/client/use-chat-search";
import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";
import { useSession } from "@/shared/client/session";


import ManagedComposer from "./ManagedComposer";

export default function ManagedChatRoom({ chatType }: { chatType: "group" | "channel" }) {
  const chat = useChatStore((state) => state.selectedChatRoom) as Chat | null;
  const session = useSession();
  const { members } = useManagedChats(chat?.id);
  const search = useChatSearch(chat?.id ?? "");
  const showSearch = search.status !== "idle";

  useEffect(() => {
    if (!search.highlightedMessageId) return;
    const timer = window.setTimeout(() => search.clearHighlight(), 1500);
    return () => window.clearTimeout(timer);
  }, [search.highlightedMessageId, search.clearHighlight]);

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
        {chatType === "group" ? (
          <GroupDropDownMenu chatId={chat.id} role={viewerRole} />
        ) : (
          <ChannelDropDownMenu chatId={chat.id} role={viewerRole} />
        )}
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
