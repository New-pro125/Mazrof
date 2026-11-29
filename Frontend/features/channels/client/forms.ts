import { z } from "zod";

export const addSubscriberSchema = z.object({
  members: z.string().trim().min(1, "Enter at least one member reference."),
});

export type AddSubscriberInputs = z.infer<typeof addSubscriberSchema>;

export const channelSchema = z.object({
  name: z.string().min(3, { message: "Channel name must be at least 3 characters" }).max(128),
  description: z.string().max(280).optional(),
});

export type ChannelFormValues = z.infer<typeof channelSchema>;

export const channelSettingsSchema = z.object({ visibility: z.enum(["private", "public"]) });

export type ChannelSettingsInputs = z.infer<typeof channelSettingsSchema>;

export const deleteMemberSchema = z.object({
  userId: z.string().min(1, "Please select a member to delete."),
});

export type DeleteMemberInputs = z.infer<typeof deleteMemberSchema>;

export const editMemberSchema = z.object({
  userId: z.string().min(1, "Please select a member to edit."),
  role: z.enum(["admin", "member"]),
});

export type EditMemberInputs = z.infer<typeof editMemberSchema>;
