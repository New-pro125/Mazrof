"use client";

import { ChannelDropDownMenu } from "@/features/channels";
import { ChatRoom } from "@/features/chat";
import { GroupDropDownMenu } from "@/features/groups";
import { PersonalChat } from "@/features/personal-chats";

export default function ChatRoomShell() {
  return (
    <ChatRoom
      directRoom={<PersonalChat />}
      groupMenu={({ chatId, role }) => <GroupDropDownMenu chatId={chatId} role={role} />}
      channelMenu={({ chatId, role }) => <ChannelDropDownMenu chatId={chatId} role={role} />}
    />
  );
}
