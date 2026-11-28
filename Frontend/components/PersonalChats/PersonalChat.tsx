"use client";

import { useEffect } from "react";

import ChatLayout from "@/components/Chats/ChatLayout";
import ChatSearchResults from "@/components/Chats/ChatSearchResults";
import InfoChatBar from "@/components/Chats/InfoChatBar";
import InputMessage from "@/components/Chats/InputMessage/InputMessage";
import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import { displayNameFor, useChatStore } from "@/features/chat";
import { useChatSearch } from "@/features/chat/client/use-chat-search";
import { useSession } from "@/shared/client/session";


function PersonalChat() {
  const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
  const session = useSession();
  const search = useChatSearch(selectedChatRoom?.id ?? "");
  const showSearch = search.status !== "idle";
  const secret = selectedChatRoom?.type === "secret";

  useEffect(() => {
    if (!search.highlightedMessageId) return;
    const timer = window.setTimeout(() => search.clearHighlight(), 1500);
    return () => window.clearTimeout(timer);
  }, [search.highlightedMessageId, search.clearHighlight]);

  if (!selectedChatRoom) return <div>Loading...</div>;
  const peer = selectedChatRoom.participants.find((participant) => participant.userId !== session?.id);

  return (
    <div>
      <InfoChatBar
        name={displayNameFor(selectedChatRoom, session?.id ?? "")}
        imageURL={peer?.avatarKey ?? undefined}
        chatType="personalChat"
        search={{
          value: search.query,
          onChange: search.setQuery,
          onSubmit: () => void search.submit(),
          onClose: search.close,
          busy: search.status === "loading",
          disabled: secret,
          disabledReason: secret ? "Search is unavailable in secret chats" : undefined,
        }}
      >
        {InfoChatBar.PersonalDrop}
      </InfoChatBar>
      <UploadingAlert />
      {showSearch ? (
        <ChatSearchResults
          results={search.results}
          nextCursor={search.nextCursor}
          status={search.status}
          error={search.error}
          outsideLoadedIds={search.outsideLoadedIds}
          participants={selectedChatRoom.participants}
          viewerId={session?.id ?? ""}
          onLoadMore={() => void search.loadMore()}
          onSelect={search.jumpTo}
        />
      ) : (
        <ChatLayout highlightedMessageId={search.highlightedMessageId} />
      )}
      <InputMessage placeHolder="Message" />
    </div>
  );
}

export default PersonalChat;
