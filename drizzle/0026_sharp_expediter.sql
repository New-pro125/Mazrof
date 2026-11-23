ALTER TABLE "chat_members" DROP CONSTRAINT "chat_members_role_check";--> statement-breakpoint
ALTER TABLE "chats" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "chat_members" ADD CONSTRAINT "chat_members_role_check" CHECK ("chat_members"."role" in ('member', 'admin', 'owner', 'subscriber'));--> statement-breakpoint
ALTER TABLE "chats" ADD CONSTRAINT "chats_description_check" CHECK ("chats"."description" is null or char_length("chats"."description") between 0 and 280);--> statement-breakpoint
ALTER TABLE "chats" ADD CONSTRAINT "chats_channel_description_check" CHECK ("chats"."type" = 'channel' or "chats"."description" is null);