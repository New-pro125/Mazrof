import { z } from "zod";

export const addMemberSchema = z.object({
  members: z.string().trim().min(1, "Enter at least one member reference."),
});

export type AddMemberInputs = z.infer<typeof addMemberSchema>;

export const deleteMemberSchema = z.object({
  userId: z.string().min(1, "Please select a member to delete."),
});

export type DeleteMemberInputs = z.infer<typeof deleteMemberSchema>;

export const editMemberSchema = z.object({
  userId: z.string().min(1, "Please select a member to edit."),
  role: z.enum(["admin", "member"]),
});

export type EditMemberInputs = z.infer<typeof editMemberSchema>;

export const groupSchema = z.object({
  name: z.string().min(3, { message: "Group name must be at least 3 characters" }).max(128),
  members: z
    .string()
    .trim()
    .transform((value) => value.replace(/^@/, "").toLowerCase())
    .refine(
      (value) => value.length === 0 || /^[a-z][a-z0-9_]{4,31}$/.test(value),
      "Use an @username",
    ),
});

export type GroupFormValues = z.infer<typeof groupSchema>;

export const groupSettingsSchema = z.object({ visibility: z.enum(["private", "public"]) });

export type GroupSettingsInputs = z.infer<typeof groupSettingsSchema>;

export const muteSchema = z.object({
  muteDuration: z.enum(["8h", "7d", "forever", "unmute"], {
    errorMap: () => ({ message: "Please select a valid mute option" }),
  }),
});

export type MuteFormValues = z.infer<typeof muteSchema>;
