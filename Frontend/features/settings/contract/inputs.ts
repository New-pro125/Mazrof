import { z } from "zod";

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{4,31}$/)
    .nullable()
    .optional(),
  bio: z.string().trim().max(70).nullable().optional(),
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9][0-9]{7,14}$/)
    .nullable()
    .optional(),
});

export const emailChangeSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export const otpSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
export const avatarSchema = z.object({ mediaId: z.string().uuid() });
export const userIdSchema = z.object({ userId: z.string().uuid() });
export const sessionIdSchema = z.object({ sessionId: z.string().uuid() });
