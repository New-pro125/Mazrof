import { z } from "zod";

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const base64url = (bytes: number) =>
  z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${Math.ceil((bytes * 4) / 3)}}$`));

export const oneTimePrekeyInputSchema = z.object({
  id: z.number().int().positive(),
  publicKey: base64url(32),
});

export const deviceRegistrationInputSchema = z.object({
  signingPublicKey: base64url(32),
  identityPublicKey: base64url(32),
  identitySignature: base64url(64),
  signedPrekey: z.object({
    id: z.number().int().positive(),
    publicKey: base64url(32),
    signature: base64url(64),
  }),
  oneTimePrekeys: z.array(oneTimePrekeyInputSchema).min(1).max(100),
});

export const prekeyReplenishmentInputSchema = z.object({
  oneTimePrekeys: z.array(oneTimePrekeyInputSchema).min(1).max(100),
});

export const deviceListQueryInputSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().regex(uuidRegex).optional(),
});

export const userParamsInputSchema = z.object({ userId: z.string().regex(uuidRegex) });
export const bundleParamsInputSchema = z.object({
  userId: z.string().regex(uuidRegex),
  deviceId: z.string().regex(uuidRegex),
});

export type DeviceRegistrationInput = z.infer<typeof deviceRegistrationInputSchema>;
export type PrekeyReplenishmentInput = z.infer<typeof prekeyReplenishmentInputSchema>;
export type DeviceListQueryInput = z.infer<typeof deviceListQueryInputSchema>;
export type UserParamsInput = z.infer<typeof userParamsInputSchema>;
export type BundleParamsInput = z.infer<typeof bundleParamsInputSchema>;
