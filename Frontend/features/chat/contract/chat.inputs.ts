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

export type OpenDirectInput = z.infer<typeof openDirectInputSchema>;
export type SendMessageInput = z.infer<typeof sendMessageInputSchema>;
export type EditMessageInput = z.infer<typeof editMessageInputSchema>;
export type DeleteMessageInput = z.infer<typeof deleteMessageInputSchema>;
export type ForwardMessageInput = z.infer<typeof forwardMessageInputSchema>;
export type MarkReadInput = z.infer<typeof markReadInputSchema>;
export type ListMessagesInput = z.infer<typeof listMessagesInputSchema>;
