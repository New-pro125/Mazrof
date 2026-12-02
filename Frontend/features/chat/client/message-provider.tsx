import { createContext, useContext } from "react";

import type { MessageType } from "../domain/message";

export type MessageViewContext = MessageType & {
  id: string;
  chatId: string;
  pinnedAt?: string | null;
  pinExpiresAt?: string | null;
};

export const MessageContext = createContext<MessageViewContext | undefined>(undefined);

export function useMessageContext() {
  const context = useContext(MessageContext);
  if (!context) throw new Error("useMessageContext must be used within a MessageProvider");
  return context;
}
