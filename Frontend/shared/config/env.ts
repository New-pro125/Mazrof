import { z } from "zod";

const schema = z.object({
  NEXT_PUBLIC_API_BASE_URL: z.string().url().default("http://localhost:4000"),
});

const parsed = schema.parse({
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
});

export const publicConfig = { apiBaseUrl: parsed.NEXT_PUBLIC_API_BASE_URL } as const;

export const legacyServerApiPrefix = String(process.env.NEXT_SERVER_IP);
