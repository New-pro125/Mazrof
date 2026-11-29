"use client";

import { SendMsIcon } from "@/shared/ui/icons";

import { useChatStore } from "../../../client/chat-store";
import { useChatActions } from "../../../client/hooks";
import { useInputTextMessage, useIsRecording } from "../../../client/input-message-store";

import { VoiceNoteHandler } from "./voice-note-handler";

export function InputMessageButtons() {
  const { textMessage, setTextMessage } = useInputTextMessage();
  const { isRecording } = useIsRecording();
  const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
  const { sendMessage } = useChatActions();

  function handleOnSendMesage(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (!selectedChatRoom) return;
    void sendMessage(selectedChatRoom.id, textMessage);
    setTextMessage("");
  }

  return (
    <>
      {isRecording === false && textMessage !== "" ? (
        <button
          className="rounded-full bg-blue-700 p-3 text-white transition-colors duration-200 hover:bg-blue-800"
          data-testid="sendMsIcon"
          onClick={handleOnSendMesage}
        >
          <SendMsIcon />
        </button>
      ) : (
        <VoiceNoteHandler />
      )}
    </>
  );
}
