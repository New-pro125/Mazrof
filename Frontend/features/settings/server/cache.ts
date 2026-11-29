import "server-only";

import { revalidateTag } from "next/cache";

export const settingsCache = {
  tags: {
    all: (userId: string) => `settings:${userId}`,
  },
  invalidate: (userId: string) => revalidateTag(settingsCache.tags.all(userId)),
};
