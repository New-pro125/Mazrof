import { z } from "zod";

import type { BlockedUser } from "../domain/settings";

export const blockedUsersDtoSchema = z.array(
  z.object({
    id: z.string().uuid(),
    username: z.string().nullable(),
    displayName: z.string(),
    avatarKey: z.string().nullable(),
    blockedAt: z.string().datetime(),
  }),
);

export const blockUserSchema = z.object({ userId: z.string().uuid() });

export function toBlockedUsers(dto: z.infer<typeof blockedUsersDtoSchema>): BlockedUser[] {
  return dto.map((item) => ({
    id: item.id,
    username: item.username,
    displayName: item.displayName,
    avatarKey: item.avatarKey,
    blockedAt: item.blockedAt,
  }));
}
