import { z } from "zod";

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const webPushSubscriptionDtoSchema = z.object({
  endpoint: z.string().url().max(2048),
  p256dh: z.string().min(1).max(256),
  auth: z.string().min(1).max(256),
});

export const targetDtoSchema = z.object({
  id: z.string().regex(uuidRegex),
  platform: z.enum(["web", "ios", "android", "custom"]),
  handleHash: z.string().length(64),
  handleHint: z.string().min(1).max(4),
  label: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const notificationCapabilitiesDtoSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(["webpush", "logging"]),
  webPush: z.object({ vapidPublicKey: z.string().min(1) }).nullable(),
});

export type WebPushSubscriptionDto = z.infer<typeof webPushSubscriptionDtoSchema>;
export type TargetDto = z.infer<typeof targetDtoSchema>;
export type NotificationCapabilitiesDto = z.infer<typeof notificationCapabilitiesDtoSchema>;
