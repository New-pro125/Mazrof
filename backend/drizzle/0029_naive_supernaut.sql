CREATE TABLE "email_change_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"consumed_at" timestamp with time zone,
	"requested_ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_change_requests_attempts_nonnegative" CHECK ("email_change_requests"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "user_storage_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"auto_download_size_limit" integer DEFAULT 50 NOT NULL,
	"max_limit_file_size" integer DEFAULT 50 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_storage_preferences_auto_download_size_limit_check" CHECK ("user_storage_preferences"."auto_download_size_limit" between 1 and 500),
	CONSTRAINT "user_storage_preferences_max_limit_file_size_check" CHECK ("user_storage_preferences"."max_limit_file_size" between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "email_change_requests" ADD CONSTRAINT "email_change_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_storage_preferences" ADD CONSTRAINT "user_storage_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_change_requests_user_id_active_unique" ON "email_change_requests" USING btree ("user_id") WHERE "email_change_requests"."consumed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "email_change_requests_email_active_unique" ON "email_change_requests" USING btree ("email") WHERE "email_change_requests"."consumed_at" is null;--> statement-breakpoint
CREATE INDEX "email_change_requests_user_id_created_at_index" ON "email_change_requests" USING btree ("user_id","created_at" DESC NULLS LAST);