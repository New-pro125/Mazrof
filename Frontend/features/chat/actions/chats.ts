"use server";

import { ZodError } from "zod";

import { toActionError, type ActionError, type ActionResult } from "@/shared/lib/action-result";

import {
  deleteDraftInputSchema,
  deleteMessageInputSchema,
  editMessageInputSchema,
  forwardMessageInputSchema,
  getDraftInputSchema,
  listMentionsInputSchema,
  listMessagesInputSchema,
  listPinsInputSchema,
  markReadInputSchema,
  mediaInputFromFormData,
  openDirectInputSchema,
  pinMessageInputSchema,
  readMentionInputSchema,
  readMentionsInputSchema,
  saveDraftInputSchema,
  searchMessagesInputSchema,
  sendMediaInputSchema,
  sendMessageInputSchema,
  unpinMessageInputSchema,
} from "../contract/chat.inputs";
import type {
  Chat,
  MentionInboxPage,
  MentionReadResult,
  Message,
  MessageDraft,
  MessagePin,
  Paged,
  ReadWatermark,
} from "../domain/chat";
import {
  deleteDraft,
  deleteText,
  editText,
  forwardText,
  getDraft,
  listMentions,
  listPinnedMessages,
  markChatRead,
  openDirect,
  pinMessage,
  readMention,
  readMentions,
  saveDraft,
  sendText,
  sendUploadedMedia,
  unpinMessage,
} from "../server/commands";
import { listChats, listMessagesPage, searchMessagesPage } from "../server/queries";

function toActionFailure(error: unknown): ActionError {
  if (error instanceof ZodError) {
    return { code: "VALIDATION", message: "Invalid input" };
  }
  return toActionError(error);
}

export async function listChatsAction(): Promise<ActionResult<Chat[]>> {
  try {
    return { ok: true, data: await listChats() };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function listMessagesAction(input: {
  chatId: string;
  cursor?: string;
}): Promise<ActionResult<Paged<Message>>> {
  try {
    const parsed = listMessagesInputSchema.parse(input);
    return { ok: true, data: await listMessagesPage(parsed.chatId, parsed.cursor) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function openDirectAction(input: {
  participantId: string;
}): Promise<ActionResult<Chat>> {
  try {
    const parsed = openDirectInputSchema.parse(input);
    return { ok: true, data: await openDirect(parsed.participantId) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function sendMessageAction(input: {
  chatId: string;
  body: string;
  replyToMessageId?: string;
}): Promise<ActionResult<Message>> {
  try {
    const parsed = sendMessageInputSchema.parse(input);
    return {
      ok: true,
      data: await sendText(parsed.chatId, parsed.body, parsed.replyToMessageId),
    };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function editMessageAction(input: {
  chatId: string;
  messageId: string;
  body: string;
}): Promise<ActionResult<Message>> {
  try {
    const parsed = editMessageInputSchema.parse(input);
    return { ok: true, data: await editText(parsed.chatId, parsed.messageId, parsed.body) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function deleteMessageAction(input: {
  chatId: string;
  messageId: string;
}): Promise<ActionResult<null>> {
  try {
    const parsed = deleteMessageInputSchema.parse(input);
    return { ok: true, data: await deleteText(parsed.chatId, parsed.messageId) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function forwardMessageAction(input: {
  chatId: string;
  messageId: string;
  targetChatId: string;
}): Promise<ActionResult<Message>> {
  try {
    const parsed = forwardMessageInputSchema.parse(input);
    return {
      ok: true,
      data: await forwardText(parsed.chatId, parsed.messageId, parsed.targetChatId),
    };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function markReadAction(input: {
  chatId: string;
  messageId?: string;
}): Promise<ActionResult<ReadWatermark>> {
  try {
    const parsed = markReadInputSchema.parse(input);
    return { ok: true, data: await markChatRead(parsed.chatId, parsed.messageId) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function searchMessagesAction(input: {
  chatId: string;
  q: string;
  cursor?: string;
}): Promise<ActionResult<Paged<Message>>> {
  try {
    const parsed = searchMessagesInputSchema.parse(input);
    return {
      ok: true,
      data: await searchMessagesPage(parsed.chatId, parsed.q, parsed.cursor),
    };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function sendMediaMessageAction(
  chatId: string,
  formData: FormData,
): Promise<ActionResult<Message>> {
  try {
    const parsed = sendMediaInputSchema.parse({
      ...mediaInputFromFormData(formData),
      chatId,
    });
    const upload = new FormData();
    upload.set("kind", parsed.kind);
    upload.set("sizeBytes", String(parsed.sizeBytes));
    if (parsed.caption) upload.set("caption", parsed.caption);
    if (parsed.durationMs !== undefined) upload.set("durationMs", String(parsed.durationMs));
    if (parsed.width !== undefined) upload.set("width", String(parsed.width));
    if (parsed.height !== undefined) upload.set("height", String(parsed.height));
    if (parsed.replyToMessageId) upload.set("replyToMessageId", parsed.replyToMessageId);
    upload.set("file", parsed.file);

    return { ok: true, data: await sendUploadedMedia(parsed.chatId, upload) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function getDraftAction(input: {
  chatId: string;
}): Promise<ActionResult<MessageDraft | null>> {
  try {
    const parsed = getDraftInputSchema.parse(input);
    return { ok: true, data: await getDraft(parsed.chatId) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function saveDraftAction(input: {
  chatId: string;
  body: string;
}): Promise<ActionResult<MessageDraft>> {
  try {
    const parsed = saveDraftInputSchema.parse(input);
    return { ok: true, data: await saveDraft(parsed.chatId, parsed.body) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function deleteDraftAction(input: { chatId: string }): Promise<ActionResult<void>> {
  try {
    const parsed = deleteDraftInputSchema.parse(input);
    await deleteDraft(parsed.chatId);
    return { ok: true, data: undefined };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function pinMessageAction(input: {
  chatId: string;
  messageId: string;
  durationSeconds: number;
}): Promise<ActionResult<MessagePin>> {
  try {
    const parsed = pinMessageInputSchema.parse(input);
    return {
      ok: true,
      data: await pinMessage(parsed.chatId, parsed.messageId, parsed.durationSeconds),
    };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function unpinMessageAction(input: {
  chatId: string;
  messageId: string;
}): Promise<ActionResult<void>> {
  try {
    const parsed = unpinMessageInputSchema.parse(input);
    await unpinMessage(parsed.chatId, parsed.messageId);
    return { ok: true, data: undefined };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function listPinnedMessagesAction(input: {
  chatId: string;
}): Promise<ActionResult<Message[]>> {
  try {
    const parsed = listPinsInputSchema.parse(input);
    return { ok: true, data: await listPinnedMessages(parsed.chatId) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function listMentionsAction(input: {
  cursor?: string;
  limit?: number;
}): Promise<ActionResult<MentionInboxPage>> {
  try {
    const parsed = listMentionsInputSchema.parse(input);
    return {
      ok: true,
      data: await listMentions(parsed.cursor, parsed.limit),
    };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function readMentionAction(input: {
  mentionId: string;
}): Promise<ActionResult<MentionReadResult>> {
  try {
    const parsed = readMentionInputSchema.parse(input);
    return { ok: true, data: await readMention(parsed.mentionId) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}

export async function readMentionsAction(input: {
  mentionIds: string[];
}): Promise<ActionResult<number>> {
  try {
    const parsed = readMentionsInputSchema.parse(input);
    return { ok: true, data: await readMentions(parsed.mentionIds) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}
