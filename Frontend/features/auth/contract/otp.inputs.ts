import { z } from "zod";

export const otpInputSchema = z.object({
  code: z.string().regex(/^\d{6}$/, { message: "OTP must be 6 digits." }),
});

export const verifyMfaInputSchema = z.object({
  challengeToken: z.string().min(20),
  code: z.string().regex(/^\d{6}$/, { message: "OTP must be 6 digits." }),
});

export type OtpInput = z.infer<typeof otpInputSchema>;
export type VerifyMfaInput = z.infer<typeof verifyMfaInputSchema>;
