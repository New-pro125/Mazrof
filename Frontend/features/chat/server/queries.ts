import "server-only";

import { fetchChats, fetchMessages, searchMessages } from "./gateway";

export async function listChats() {
  return fetchChats();
}

export async function listMessagesPage(chatId: string, cursor?: string) {
  return fetchMessages(chatId, cursor);
}

export async function searchMessagesPage(chatId: string, q: string, cursor?: string) {
  return searchMessages(chatId, q, cursor);
}
