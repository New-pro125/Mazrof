import { z } from "zod";

import type { ViewerSettings } from "../domain/settings";

export const meDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  createdAt: z.string().datetime(),
  sessionVersion: z.number().int().min(1),
  mfaEnabled: z.boolean(),
  mfaEnrolledAt: z.string().datetime().nullable(),
  emailVerifiedAt: z.string().datetime().nullable(),
  username: z.string().nullable(),
  bio: z.string().nullable(),
  phone: z.string().nullable(),
  avatarKey: z.string().nullable(),
  avatarUrl: z.string().url().nullable(),
  avatarUrlExpiresAt: z.string().datetime().nullable(),
  pendingEmail: z.string().email().nullable(),
});

export type MeDto = z.infer<typeof meDtoSchema>;

// Frontend pins zod ^3.23.8 (Frontend/package.json:72). Use z.string().uuid(),
// z.string().email(), z.string().url(), and z.string().datetime() everywhere in
// this feature; z.uuid(), z.email(), z.url(), and z.iso.datetime() are zod 4 APIs.

export function toViewerSettings(dto: MeDto): ViewerSettings {
  return {
    id: dto.id,
    email: dto.email,
    displayName: dto.displayName,
    username: dto.username,
    bio: dto.bio,
    phone: dto.phone,
    avatarKey: dto.avatarKey,
    avatarUrl: dto.avatarUrl,
    avatarUrlExpiresAt: dto.avatarUrlExpiresAt,
    pendingEmail: dto.pendingEmail,
    emailVerifiedAt: dto.emailVerifiedAt,
  };
}
