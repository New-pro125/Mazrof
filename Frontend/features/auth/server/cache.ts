import "server-only";

import { revalidateTag } from "next/cache";

export const authCache = {
  tags: { me: (userId: string) => `auth:me:${userId}` },
  ttl: { me: 60 },
} as const;

export function invalidateAuth(userId: string): void {
  revalidateTag(authCache.tags.me(userId));
}
