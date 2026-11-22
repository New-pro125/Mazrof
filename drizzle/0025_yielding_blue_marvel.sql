CREATE TABLE "group_invites" (
	"chat_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"token_hint" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_invites_pkey" PRIMARY KEY("chat_id"),
	CONSTRAINT "group_invites_token_hash_check" CHECK (char_length("group_invites"."token_hash") = 64),
	CONSTRAINT "group_invites_token_hint_check" CHECK (char_length("group_invites"."token_hint") = 4)
);
--> statement-breakpoint
ALTER TABLE "chats" ADD COLUMN "visibility" text DEFAULT 'private' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_invites" ADD CONSTRAINT "group_invites_chat_id_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_invites" ADD CONSTRAINT "group_invites_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "group_invites_token_hash_unique" ON "group_invites" USING btree ("token_hash");--> statement-breakpoint
ALTER TABLE "chats" ADD CONSTRAINT "chats_visibility_check" CHECK ("chats"."visibility" in ('private', 'public'));