import { z } from "zod";

const registerFields = z.object({
  name: z.string().min(3).max(100),
  username: z.string().regex(/^[a-z][a-z0-9_]{4,31}$/, {
    message:
      "Username must be 5-32 lowercase letters, numbers or underscores and start with a letter",
  }),
  email: z.string().email(),
  phoneNumber: z.string().regex(/^\+[1-9]\d{7,14}$/, { message: "Invalid phone number" }),
  password: z.string().min(12, { message: "Password must be at least 12 characters" }).max(128),
  repeatPassword: z.string(),
});

const matchesPasswords = <T extends { password: string; repeatPassword: string }>(data: T) =>
  data.password === data.repeatPassword;
const passwordMismatch = { message: "Passwords do not match", path: ["repeatPassword"] };

export const registerInputSchema = registerFields.refine(matchesPasswords, passwordMismatch);

export const registerActionInputSchema = registerFields
  .extend({
    publicKey: z.string().min(1),
    privateKey: z.string().min(1),
  })
  .refine(matchesPasswords, passwordMismatch);

export type RegisterInput = z.infer<typeof registerInputSchema>;
export type RegisterActionInput = z.infer<typeof registerActionInputSchema>;

export function toRegisterBody(input: RegisterInput) {
  return {
    email: input.email.trim().toLowerCase(),
    displayName: input.name,
    password: input.password,
    deviceType: "web" as const,
  };
}

export function toProfilePatchBody(input: RegisterInput) {
  return {
    username: input.username,
    phone: input.phoneNumber,
  };
}
