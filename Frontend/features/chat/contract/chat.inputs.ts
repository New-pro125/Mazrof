import { z } from "zod";

const uuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
const body = z.string().trim().min(1).max(4096);

export const openDirectInputSchema = z.object({ participantId: uuid });
export const sendMessageInputSchema = z.object({
  chatId: uuid,
  body,
  replyToMessageId: uuid.optional(),
});
export const editMessageInputSchema = z.object({
  chatId: uuid,
  messageId: uuid,
  body,
});
export const deleteMessageInputSchema = z.object({ chatId: uuid, messageId: uuid });
export const forwardMessageInputSchema = z.object({
  chatId: uuid,
  messageId: uuid,
  targetChatId: uuid,
});
export const markReadInputSchema = z.object({
  chatId: uuid,
  messageId: uuid.optional(),
});
export const listMessagesInputSchema = z.object({ chatId: uuid, cursor: uuid.optional() });
export const searchMessagesInputSchema = z.object({
  chatId: uuid,
  q: z.string().trim().min(1).max(200),
  cursor: uuid.optional(),
});

export const saveDraftInputSchema = z.object({
  chatId: uuid,
  body: z.string().trim().min(1).max(4096),
});

export const getDraftInputSchema = z.object({
  chatId: uuid,
});

export const deleteDraftInputSchema = getDraftInputSchema;

export const pinMessageInputSchema = z.object({
  chatId: uuid,
  messageId: uuid,
  durationSeconds: z.number().int().min(60).max(604800),
});
export const unpinMessageInputSchema = z.object({ chatId: uuid, messageId: uuid });
export const listPinsInputSchema = z.object({ chatId: uuid });

export const listMentionsInputSchema = z.object({
  cursor: uuid.optional(),
  limit: z.number().int().min(1).max(100).default(30),
});
export const readMentionInputSchema = z.object({ mentionId: uuid });
export const readMentionsInputSchema = z.object({
  mentionIds: z.array(uuid).min(1).max(100),
});

export type OpenDirectInput = z.infer<typeof openDirectInputSchema>;
export type SendMessageInput = z.infer<typeof sendMessageInputSchema>;
export type EditMessageInput = z.infer<typeof editMessageInputSchema>;
export type DeleteMessageInput = z.infer<typeof deleteMessageInputSchema>;
export type ForwardMessageInput = z.infer<typeof forwardMessageInputSchema>;
export type MarkReadInput = z.infer<typeof markReadInputSchema>;
export type ListMessagesInput = z.infer<typeof listMessagesInputSchema>;
export type SearchMessagesInput = z.infer<typeof searchMessagesInputSchema>;
export type PinMessageInput = z.infer<typeof pinMessageInputSchema>;
export type UnpinMessageInput = z.infer<typeof unpinMessageInputSchema>;
export type ListPinsInput = z.infer<typeof listPinsInputSchema>;
export type ListMentionsInput = z.infer<typeof listMentionsInputSchema>;
export type ReadMentionInput = z.infer<typeof readMentionInputSchema>;
export type ReadMentionsInput = z.infer<typeof readMentionsInputSchema>;

const mediaKind = z.enum(["image", "video", "document", "voice_note"]);

export const sendMediaInputSchema = z.object({
  chatId: uuid,
  kind: mediaKind,
  sizeBytes: z.coerce.number().int().positive(),
  caption: z.string().trim().min(1).max(1000).optional(),
  durationMs: z.coerce.number().int().min(1).max(86_400_000).optional(),
  width: z.coerce.number().int().min(1).max(16_384).optional(),
  height: z.coerce.number().int().min(1).max(16_384).optional(),
  replyToMessageId: uuid.optional(),
  file: z.instanceof(File),
});

export function mediaInputFromFormData(formData: FormData): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  const fields = [
    "kind",
    "sizeBytes",
    "caption",
    "durationMs",
    "width",
    "height",
    "replyToMessageId",
  ] as const;

  for (const key of fields) {
    const value = formData.get(key);
    if (typeof value === "string" && value.length > 0) input[key] = value;
  }
  const file = formData.get("file");
  if (file instanceof File) input.file = file;
  return input;
}

export type SendMediaInput = z.infer<typeof sendMediaInputSchema>;
