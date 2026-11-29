/// <reference types="zod-openapi" />
import { z } from 'zod';

const authenticatedUserFields = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  createdAt: z.iso.datetime(),
  sessionVersion: z.number().int().min(1),
  mfaEnabled: z.boolean(),
  mfaEnrolledAt: z.iso.datetime().nullable(),
  emailVerifiedAt: z.iso.datetime().nullable(),
  username: z.string().nullable(),
  bio: z.string().nullable(),
  phone: z.string().nullable(),
  avatarKey: z.string().nullable(),
});

export const authenticatedUserSchema = authenticatedUserFields.meta({ id: 'AuthenticatedUser' });

export const meDtoSchema = authenticatedUserFields
  .extend({
    avatarUrl: z.url().nullable(),
    avatarUrlExpiresAt: z.iso.datetime().nullable(),
    pendingEmail: z.email().nullable(),
  })
  .meta({ id: 'Me' });
