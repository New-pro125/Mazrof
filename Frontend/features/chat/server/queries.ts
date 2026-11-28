import "server-only";

import { fetchChats, fetchMessages } from "./gateway";

export async function listChats() {
  return fetchChats();
}

export async function listMessagesPage(chatId: string, cursor?: string) {
  return fetchMessages(chatId, cursor);
}
