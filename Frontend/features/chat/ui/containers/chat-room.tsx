"use client";

import { useEffect, type ReactNode } from "react";

import { useChatStore } from "../../client/chat-store";
import { useChatActions } from "../../client/hooks";
import type { ManagedChatViewerRole } from "../../domain/managed-chat";

import { ManagedChatRoom } from "./managed-chat-room";

export type ManagedMenuSlotProps = { chatId: string; role: ManagedChatViewerRole };
export type ManagedChatMenuSlot = (props: ManagedMenuSlotProps) => ReactNode;
export type ChatRoomProps = {
  directRoom?: ReactNode;
  groupMenu?: ManagedChatMenuSlot;
  channelMenu?: ManagedChatMenuSlot;
};

export function ChatRoom({ directRoom, groupMenu, channelMenu }: ChatRoomProps) {
  const selected = useChatStore((state) => state.selectedChatRoom);
  const { markRead } = useChatActions();
  const selectedId = selected?.id;

  useEffect(() => {
    if (!selectedId) return;
    const messages = useChatStore.getState().getMessages(selectedId);
    void markRead(selectedId, messages.at(-1)?.id);
  }, [selectedId, markRead]);

  return (
    <div
      className={`bg-light dark:bg-dark relative ${
        !selected && "hidden"
      } min-h-screen flex-1 overflow-hidden md:block`}
    >
      {selected?.type === "direct" && directRoom}
      {selected?.type === "group" && <ManagedChatRoom chatType="group" groupMenu={groupMenu} />}
      {selected?.type === "channel" && (
        <ManagedChatRoom chatType="channel" channelMenu={channelMenu} />
      )}
    </div>
  );
}
