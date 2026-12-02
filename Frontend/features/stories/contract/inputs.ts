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
export const mediaIdInputSchema = z.object({ mediaId: z.string().min(1) });
export const userStoriesInputSchema = z.object({ userId: z.string().min(1) });

/** Mirrors the backend MEDIA_MAX_BYTES default; the backend remains authoritative. */
export const STORY_MEDIA_MAX_BYTES = 50 * 1024 * 1024;

export const STORY_MEDIA_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "video/mp4",
  "video/webm",
] as const;

/** Browser types can carry codec parameters; the media policy expects the bare MIME type. */
export function storyMediaContentType(type: string): string {
  return type.split(";")[0]?.trim().toLowerCase() ?? "";
}

const storyMediaFileSchema = z.custom<File>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).type === "string" &&
    typeof (value as File).size === "number" &&
    typeof (value as File).arrayBuffer === "function",
  { message: "A media file is required" },
);

/** clientId identifies one submit intent so repeated submits cannot create duplicate stories. */
export const createMediaStoryInputSchema = z.object({
  file: storyMediaFileSchema,
  caption: z.string().max(700).nullish(),
  clientId: z.string().min(1).max(128),
});

export type CreateStoryInput = z.infer<typeof createStoryInputSchema>;
export type DeleteStoryInput = z.infer<typeof deleteStoryInputSchema>;
export type ResolveStoryMediaInput = z.infer<typeof resolveStoryMediaInputSchema>;
export type CreateMediaStoryInput = z.infer<typeof createMediaStoryInputSchema>;
export type MediaIdInput = z.infer<typeof mediaIdInputSchema>;
export type UserStoriesInput = z.infer<typeof userStoriesInputSchema>;
