"use client";

import { useState } from "react";

import InputMessage from "@/components/Chats/InputMessage/InputMessage";
import { sendMessageAction } from "@/features/chat";
import { chatIdDtoSchema } from "@/features/chat/contract/chat.dto";
import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";

type Props = {
  chatId: string;
  chatType: "group" | "channel";
  viewerRole: ManagedChatViewerRole;
};

export default function ManagedComposer({ chatId, chatType, viewerRole }: Props) {
  const [replyToMessageId, setReplyToMessageId] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (viewerRole === "none") {
    return <div data-test="managed-compose-loading">Checking permissions...</div>;
  }

  if (chatType === "channel" && viewerRole === "subscriber") {
    const onSubmit = async (event: React.FormEvent) => {
      event.preventDefault();
      if (!chatIdDtoSchema.safeParse(replyToMessageId).success) {
        setError("Enter a valid message ID");
        return;
      }
      if (!body.trim()) {
        setError("Enter a reply");
        return;
      }
      const result = await sendMessageAction({
        chatId,
        body: body.trim(),
        replyToMessageId,
      });
      if (!result.ok) {
        setError("error" in result ? result.error.message : "Failed to send reply");
        return;
      }
      setBody("");
      setError(null);
    };

    return (
      <form data-test="channel-reply-only" onSubmit={onSubmit} className="absolute bottom-5 flex gap-2">
        <span>Reply only</span>
        <input
          aria-label="Reply to message ID"
          placeholder="Reply to message ID"
          value={replyToMessageId}
          onChange={(event) => setReplyToMessageId(event.target.value)}
        />
        <input
          aria-label="Reply"
          placeholder="Reply"
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <button type="submit">Reply</button>
        {error && <p data-test="channel-reply-error">{error}</p>}
      </form>
    );
  }

  return <InputMessage placeHolder="Message" />;
}
