"use client";

import { ChatRoom } from "@/features/chat";
import { PersonalChat } from "@/features/personal-chats";

export default function ChatRoomShell() {
  return <ChatRoom directRoom={<PersonalChat />} />;
}
