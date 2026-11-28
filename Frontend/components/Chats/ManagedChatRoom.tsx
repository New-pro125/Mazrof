"use client";

import ChatLayout from "@/components/Chats/ChatLayout";
import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import InfoChatBar from "@/components/Chats/InfoChatBar";
import ChannelDropDownMenu from "@/components/Channels/ChannelDropDownMenu";
import GroupDropDownMenu from "@/components/Groups/GroupDropDownMenu";
import { displayNameFor, useChatStore, useManagedChats, type Chat } from "@/features/chat";
import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";
import { useSession } from "@/shared/client/session";
import ManagedComposer from "./ManagedComposer";

export default function ManagedChatRoom({ chatType }: { chatType: "group" | "channel" }) {
  const chat = useChatStore((state) => state.selectedChatRoom) as Chat | null;
  const session = useSession();
  const { members } = useManagedChats(chat?.id);
  if (!chat) return <div>Loading...</div>;

  const viewerRole: ManagedChatViewerRole =
    members.find((member) => member.userId === session?.id)?.role ?? "none";

  return (
    <div>
      <InfoChatBar
        name={displayNameFor(chat, session?.id ?? "")}
        chatType={chatType}
      >
        {chatType === "group" ? (
          <GroupDropDownMenu chatId={chat.id} role={viewerRole} />
        ) : (
          <ChannelDropDownMenu chatId={chat.id} role={viewerRole} />
        )}
      </InfoChatBar>
      <UploadingAlert />
      <ChatLayout />
      <ManagedComposer chatId={chat.id} chatType={chatType} viewerRole={viewerRole} />
    </div>
  );
}
