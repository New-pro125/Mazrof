"use client";

import { ManagedChatRoom } from "@/features/chat";

import { ChannelDropDownMenu } from "./channel-drop-down-menu";

export function ChannelChats() {
  return (
    <ManagedChatRoom
      chatType="channel"
      channelMenu={({ chatId, role }) => <ChannelDropDownMenu chatId={chatId} role={role} />}
    />
  );
}
