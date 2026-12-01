import { z } from 'zod';

export const notificationPlatformSchema = z.enum(['web', 'ios', 'android', 'custom']);

export const webPushSubscriptionSchema = z
  .object({
    endpoint: z
      .url()
      .max(2048)
      .refine((value) => new URL(value).protocol === 'https:', 'endpoint must be an https URL'),
    p256dh: z.base64url().min(1).max(256),
    auth: z.base64url().min(1).max(256),
  })
  .strict();

const webTargetSchema = z
  .object({
    platform: z.literal('web'),
    subscription: webPushSubscriptionSchema,
    label: z.string().min(1).max(120).optional(),
  })
  .strict();

const opaqueTargetSchema = z
  .object({
    platform: z.enum(['ios', 'android', 'custom']),
    handle: z.string().min(1).max(2048),
    label: z.string().min(1).max(120).optional(),
  })
  .strict();

export const createTargetSchema = z.discriminatedUnion('platform', [
  webTargetSchema,
  opaqueTargetSchema,
]);

export const targetParamsSchema = z.object({ targetId: z.uuid() }).strict();

export const notificationCapabilitiesSchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(['webpush', 'logging']),
    webPush: z
      .object({
        vapidPublicKey: z.string().min(1),
      })
      .strict()
      .nullable(),
  })
  .strict();

export const targetSchema = z
  .object({
    id: z.uuid(),
    platform: notificationPlatformSchema,
    handleHash: z.string().length(64),
    handleHint: z.string().min(1).max(4),
    label: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'NotificationTarget' });

export type CreateTargetInput = z.infer<typeof createTargetSchema>;
