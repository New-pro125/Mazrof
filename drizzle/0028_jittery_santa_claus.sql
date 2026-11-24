CREATE TABLE "notification_outbox" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_outbox_type_check" CHECK ("notification_outbox"."type" in ('message_created', 'message_reply', 'mention_created')),
	CONSTRAINT "notification_outbox_status_check" CHECK ("notification_outbox"."status" in ('pending', 'sent', 'failed', 'dead')),
	CONSTRAINT "notification_outbox_attempts_check" CHECK ("notification_outbox"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "notification_targets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"handle_ciphertext" text NOT NULL,
	"handle_iv" text NOT NULL,
	"handle_auth_tag" text NOT NULL,
	"handle_hash" text NOT NULL,
	"handle_hint" text NOT NULL,
	"label" text,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_targets_platform_check" CHECK ("notification_targets"."platform" in ('web', 'ios', 'android', 'custom')),
	CONSTRAINT "notification_targets_handle_hash_check" CHECK (char_length("notification_targets"."handle_hash") = 64),
	CONSTRAINT "notification_targets_handle_hint_check" CHECK (char_length("notification_targets"."handle_hint") between 1 and 4),
	CONSTRAINT "notification_targets_label_check" CHECK ("notification_targets"."label" is null or char_length("notification_targets"."label") between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_target_id_notification_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."notification_targets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_targets" ADD CONSTRAINT "notification_targets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_outbox_event_user_type_unique" ON "notification_outbox" USING btree ("event_id","user_id","type");--> statement-breakpoint
CREATE INDEX "notification_outbox_status_next_index" ON "notification_outbox" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "notification_outbox_user_created_index" ON "notification_outbox" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "notification_targets_user_hash_active_unique" ON "notification_targets" USING btree ("user_id","handle_hash") WHERE "notification_targets"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "notification_targets_user_created_index" ON "notification_targets" USING btree ("user_id","created_at" DESC NULLS LAST);