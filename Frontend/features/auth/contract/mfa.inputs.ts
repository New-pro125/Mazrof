import { z } from "zod";

export const mfaCodeInputSchema = z.string().regex(/^\d{6}$/, {
  message: "Authenticator code must be 6 digits.",
});

export const mfaCodeRequestSchema = z.object({ code: mfaCodeInputSchema });

export type MfaCodeInput = z.infer<typeof mfaCodeInputSchema>;
export type MfaCodeRequest = z.infer<typeof mfaCodeRequestSchema>;
