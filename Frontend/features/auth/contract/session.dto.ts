import { z } from "zod";

export const authenticatedUserDtoSchema = z
  .object({
    id: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
    email: z.string().email(),
    displayName: z.string().min(1),
    createdAt: z.string(),
    sessionVersion: z.number().int(),
    mfaEnabled: z.boolean(),
    mfaEnrolledAt: z.string().nullable(),
    emailVerifiedAt: z.string().nullable(),
    username: z.string().nullable(),
    bio: z.string().nullable(),
    phone: z.string().nullable(),
    avatarKey: z.string().nullable(),
  })
  .passthrough();

export const issuedTokensDtoSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(20),
  tokenType: z.literal("Bearer"),
  expiresIn: z.number().int(),
  refreshExpiresAt: z.string(),
});

export const authenticationResultDtoSchema = z.object({
  user: authenticatedUserDtoSchema,
  tokens: issuedTokensDtoSchema,
});

export const mfaChallengeDtoSchema = z.object({
  mfaRequired: z.literal(true),
  challengeToken: z.string().min(20),
  expiresAt: z.string(),
});

export type AuthenticatedUserDto = z.infer<typeof authenticatedUserDtoSchema>;
