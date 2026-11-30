import { z } from "zod";

/** Matches the backend object-key rules: no traversal and a bounded length. */
const storyObjectKeySchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, "Must be a valid object key")
  .refine((value) => !value.includes(".."), "Must not contain path traversal");

export const createStoryInputSchema = z
  .object({
    caption: z.string().min(1).max(700).optional(),
    mediaKey: storyObjectKeySchema.optional(),
  })
  .refine((value) => value.caption !== undefined || value.mediaKey !== undefined, {
    message: "A story requires a caption or a media key",
  });

export const deleteStoryInputSchema = z.object({ id: z.string().min(1) });
export const resolveStoryMediaInputSchema = z.object({ objectKey: storyObjectKeySchema });

export type CreateStoryInput = z.infer<typeof createStoryInputSchema>;
export type DeleteStoryInput = z.infer<typeof deleteStoryInputSchema>;
export type ResolveStoryMediaInput = z.infer<typeof resolveStoryMediaInputSchema>;
