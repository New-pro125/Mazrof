import { z } from "zod";

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const base64url = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/)
  .min(1)
  .max(256);

export const webPushSubscriptionInputSchema = z
  .object({
    endpoint: z
      .string()
      .url()
      .max(2048)
      .refine((value) => new URL(value).protocol === "https:", "endpoint must be an https URL"),
    p256dh: base64url,
    auth: base64url,
  })
  .strict();

const webTargetInputSchema = z
  .object({
    platform: z.literal("web"),
    subscription: webPushSubscriptionInputSchema,
    label: z.string().min(1).max(120).optional(),
  })
  .strict();

const opaqueTargetInputSchema = z
  .object({
    platform: z.enum(["ios", "android", "custom"]),
    handle: z.string().min(1).max(2048),
    label: z.string().min(1).max(120).optional(),
  })
  .strict();

export const createTargetInputSchema = z.discriminatedUnion("platform", [
  webTargetInputSchema,
  opaqueTargetInputSchema,
]);

export const targetParamsInputSchema = z.object({ targetId: z.string().regex(uuidRegex) });

export type CreateTargetInput = z.infer<typeof createTargetInputSchema>;
export type TargetParamsInput = z.infer<typeof targetParamsInputSchema>;
