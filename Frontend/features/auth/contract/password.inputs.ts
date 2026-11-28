import { z } from "zod";

export const forgotPasswordInputSchema = z.object({ email: z.string().email() });

export const resetPasswordInputSchema = z.object({
  resetToken: z.string().min(20),
  newPassword: z.string().min(12).max(128),
});

export const verifyPasswordOtpInputSchema = z.object({
  email: z.string().email(),
  otp: z.string().regex(/^\d{6}$/),
});

export const verifiedResetTokenDtoSchema = z.object({
  resetToken: z.string().min(20),
  expiresAt: z.string(),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;
export type VerifyPasswordOtpInput = z.infer<typeof verifyPasswordOtpInputSchema>;
