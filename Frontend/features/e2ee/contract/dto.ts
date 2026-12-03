import { z } from "zod";

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const base64url = (bytes: number) =>
  z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${Math.ceil((bytes * 4) / 3)}}$`));

export const oneTimePrekeyDtoSchema = z.object({
  id: z.number().int().positive(),
  publicKey: base64url(32),
});

export const deviceDtoSchema = z.object({
  deviceId: z.string().regex(uuidRegex),
  userId: z.string().regex(uuidRegex),
  identityPublicKey: base64url(32),
  signingPublicKey: base64url(32),
  identitySignature: base64url(64),
  signedPrekeyId: z.number().int().positive(),
  hasOneTimePreKeys: z.boolean(),
  rotatedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const currentDeviceDtoSchema = z.object({
  deviceId: z.string().regex(uuidRegex),
  device: deviceDtoSchema.nullable(),
});

export const listPaginationDtoSchema = z.object({
  nextCursor: z.string().nullable(),
  pageSize: z.number().int().nonnegative(),
});

export const bundleDtoSchema = z.object({
  deviceId: z.string().regex(uuidRegex),
  userId: z.string().regex(uuidRegex),
  signingPublicKey: base64url(32),
  identityPublicKey: base64url(32),
  identitySignature: base64url(64),
  signedPrekey: z.object({
    id: z.number().int().positive(),
    publicKey: base64url(32),
    signature: base64url(64),
  }),
  oneTimePrekey: z.object({
    id: z.number().int().positive(),
    publicKey: base64url(32),
  }),
});

export type OneTimePrekeyDto = z.infer<typeof oneTimePrekeyDtoSchema>;
export type DeviceDto = z.infer<typeof deviceDtoSchema>;
export type CurrentDeviceDto = z.infer<typeof currentDeviceDtoSchema>;
export type ListPaginationDto = z.infer<typeof listPaginationDtoSchema>;
export type BundleDto = z.infer<typeof bundleDtoSchema>;
