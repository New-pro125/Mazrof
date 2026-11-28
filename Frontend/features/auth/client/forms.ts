import { zodResolver } from "@hookform/resolvers/zod";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { z } from "zod";

import { loginInputSchema } from "../contract/login.inputs";

// UI-only schemas preserve the existing validation copy. The contract schemas still
// validate the values sent to actions after the containers map form fields. Per the
// design spec, only the signup username-format and password-length messages change.
const registerFormSchema = z
  .object({
    name: z
      .string()
      .min(1, { message: "Name is required" })
      .min(3, { message: "Name must have at least 3 characters" })
      .max(50, { message: "Name cannot be longer than 50 characters" })
      .regex(/^[a-zA-Z0-9\s]+$/, {
        message: "Name can only contain letters, numbers, and spaces",
      })
      .regex(/[a-zA-Z]/, {
        message: "Name must contain at least one letter",
      }),
    username: z
      .string()
      .min(1, { message: "Username is required" })
      .min(3, { message: "Username must have at least 3 characters" })
      .max(30, { message: "Username cannot be longer than 30 characters" })
      .regex(/^[a-z][a-z0-9_]{4,31}$/, {
        message:
          "Username must be 5-32 lowercase letters, numbers or underscores and start with a letter",
      }),
    email: z.string().email({ message: "Email is invalid" }),
    phoneNumber: z.string().refine(
      (value) => {
        const phoneNumber = parsePhoneNumberFromString(value);
        return phoneNumber && phoneNumber.isValid();
      },
      { message: "Invalid phone number" },
    ),
    password: z
      .string()
      .min(12, { message: "Password must be at least 12 characters" })
      .regex(/[A-Z]/, { message: "Password must contain at least one uppercase letter" })
      .regex(/[a-z]/, { message: "Password must contain at least one lowercase letter" })
      .regex(/\d/, { message: "Password must contain at least one number" })
      .regex(/[^a-zA-Z0-9]/, {
        message: "Password must contain at least one special character",
      }),
    repeatPassword: z.string().min(8, { message: "Repeat password must be at least 8 characters" }),
  })
  .refine((data) => data.password === data.repeatPassword, {
    message: "Passwords do not match",
    path: ["repeatPassword"],
  });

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
export const registerResolver = zodResolver(registerFormSchema);
export const forgetResolver = zodResolver(forgetFormSchema);
export const resetResolver = zodResolver(resetFormSchema);

export type LoginFormValues = z.infer<typeof loginInputSchema>;
export type SignupFormValues = z.infer<typeof registerFormSchema>;
export type ForgetPasswordFormValues = z.infer<typeof forgetFormSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetFormSchema>;
