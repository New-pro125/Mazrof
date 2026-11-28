import { z } from "zod";

export const forgotPasswordInputSchema = z.object({ email: z.string().email() });

export const resetPasswordInputSchema = z.object({
  resetToken: z.string().min(20),
  newPassword: z.string().min(12).max(128),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;
