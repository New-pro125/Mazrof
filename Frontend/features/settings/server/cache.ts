import "server-only";

export const settingsCache = {
  tags: {
    all: (userId: string) => `settings:${userId}`,
  },
};
