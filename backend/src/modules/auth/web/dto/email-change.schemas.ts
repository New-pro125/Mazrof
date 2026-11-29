import { z } from 'zod';

export const requestEmailChangeSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});

export const verifyEmailChangeSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});
