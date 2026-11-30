import { z } from 'zod';

/** Body for requesting a presigned upload. Size limits are enforced by config. */
export const createUploadSchema = z.object({
  contentType: z.string().min(1).max(128),
  sizeBytes: z.number().int().positive(),
});

export const mediaParamsSchema = z.object({ id: z.uuid() });

/**
 * The opaque object keys emitted by this module are safe to accept as request
 * bodies, but they are still validated to rule out traversal and oversized
 * input before a lookup or presign happens.
 */
const mediaObjectKeySchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, 'objectKey must be a valid media object key')
  .refine((value) => !value.includes('..'), 'objectKey must not contain ".."');

/** Body for resolving a ready object key without owning the media row. */
export const resolveMediaSchema = z.object({ objectKey: mediaObjectKeySchema });

export const mediaResolveSchema = z
  .object({
    objectKey: z.string(),
    status: z.literal('ready'),
    contentType: z.string(),
    sizeBytes: z.number().int().positive(),
    downloadUrl: z.url(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'MediaResolve' });

export const uploadTicketSchema = z
  .object({
    mediaId: z.uuid(),
    objectKey: z.string(),
    uploadUrl: z.url(),
    headers: z.object({
      'Content-Type': z.string(),
      'Content-Length': z.string(),
    }),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'UploadTicket' });

export const downloadTicketSchema = z
  .object({
    mediaId: z.uuid(),
    status: z.literal('ready'),
    contentType: z.string(),
    sizeBytes: z.number().int().positive(),
    sha256: z.string().nullable(),
    downloadUrl: z.url(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'DownloadTicket' });

export type CreateUploadSchema = z.infer<typeof createUploadSchema>;
