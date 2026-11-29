"use client";

import { ManagedChatRoom } from "@/features/chat";

import { GroupDropDownMenu } from "./group-drop-down-menu";

export function GroupChats() {
  return (
    <ManagedChatRoom
      chatType="group"
      groupMenu={({ chatId, role }) => <GroupDropDownMenu chatId={chatId} role={role} />}
    />
  );
}
