import "server-only";

import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const parsed = schema.parse({ NODE_ENV: process.env.NODE_ENV });

export const serverEnv = { nodeEnv: parsed.NODE_ENV } as const;
