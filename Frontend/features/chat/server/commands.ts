import "server-only";

import {
  deleteDraft as deleteDraftGateway,
  getDraft as getDraftGateway,
  patchMessage,
  postForward,
  postMarkRead,
  postMessage,
  postOpenDirect,
  postUploadedMedia,
  removeMessage,
  saveDraft as saveDraftGateway,
} from "./gateway";

export async function openDirect(participantId: string) {
  return postOpenDirect(participantId);
}

export async function sendText(chatId: string, body: string, replyToMessageId?: string) {
  return postMessage(chatId, body, replyToMessageId);
}

export async function editText(chatId: string, messageId: string, body: string) {
  return patchMessage(chatId, messageId, body);
}

export async function deleteText(chatId: string, messageId: string) {
  return removeMessage(chatId, messageId);
}

export async function forwardText(chatId: string, messageId: string, targetChatId: string) {
  return postForward(chatId, messageId, targetChatId);
}

export async function markChatRead(chatId: string, messageId?: string) {
  return postMarkRead(chatId, messageId);
}

export async function sendUploadedMedia(chatId: string, formData: FormData) {
  return postUploadedMedia(chatId, formData);
}

export async function getDraft(chatId: string) {
  return getDraftGateway(chatId);
}

export async function saveDraft(chatId: string, body: string) {
  return saveDraftGateway(chatId, body);
}

export async function deleteDraft(chatId: string) {
  return deleteDraftGateway(chatId);
}
