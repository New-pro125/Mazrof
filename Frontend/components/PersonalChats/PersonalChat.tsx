"use client";

import InfoChatBar from "@/components/Chats/InfoChatBar";
import ChatLayout from "@/components/Chats/ChatLayout";
import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import InputMessage from "@/components/Chats/InputMessage/InputMessage";
import { displayNameFor, useChatStore } from "@/features/chat";
import { useSession } from "@/shared/client/session";

function PersonalChat() {
  const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
  const session = useSession();
  if (!selectedChatRoom) return <div>Loading...</div>;
  const peer = selectedChatRoom.participants.find((p) => p.userId !== session?.id);

  return (
    <div>
      <InfoChatBar
        name={displayNameFor(selectedChatRoom, session?.id ?? "")}
        imageURL={peer?.avatarKey ?? undefined}
        chatType="personalChat"
      >
        {InfoChatBar.PersonalDrop}
      </InfoChatBar>
      <UploadingAlert />
      <ChatLayout />
      <InputMessage placeHolder="Message" />
    </div>
  );
}

export default PersonalChat;
