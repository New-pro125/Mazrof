import { z } from 'zod';

export const notificationPlatformSchema = z.enum(['web', 'ios', 'android', 'custom']);

export const createTargetSchema = z
  .object({
    platform: notificationPlatformSchema,
    handle: z.string().min(1).max(2048),
    label: z.string().min(1).max(120).optional(),
  })
  .strict();

export const targetParamsSchema = z.object({ targetId: z.uuid() }).strict();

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
