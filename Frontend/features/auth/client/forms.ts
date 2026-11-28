import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { loginInputSchema } from "../contract/login.inputs";
import { registerInputSchema } from "../contract/register.inputs";

// UI-only schemas preserve the existing validation copy. The contract schemas still
// validate the values sent to actions after the reset container maps form fields.
const forgetFormSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

const resetFormSchema = z
  .object({
    password: z.string().min(8, { message: "Password must be at least 8 characters long" }),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginResolver = zodResolver(loginInputSchema);
export const registerResolver = zodResolver(registerInputSchema);
export const forgetResolver = zodResolver(forgetFormSchema);
export const resetResolver = zodResolver(resetFormSchema);

export type LoginFormValues = z.infer<typeof loginInputSchema>;
export type SignupFormValues = z.infer<typeof registerInputSchema>;
export type ForgetPasswordFormValues = z.infer<typeof forgetFormSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetFormSchema>;
