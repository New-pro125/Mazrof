import { z } from "zod";

export const mfaStatusDtoSchema = z.object({
  available: z.boolean(),
  enabled: z.boolean(),
  enrolledAt: z.string().nullable(),
  recoveryCodesRemaining: z.number().int().min(0),
});

export const mfaEnrollmentDtoSchema = z.object({
  secret: z.string().min(1),
  otpauthUrl: z.string().min(1),
  expiresAt: z.string(),
});

export const recoveryCodesDtoSchema = z.object({
  recoveryCodes: z.array(z.string().min(1)),
});
