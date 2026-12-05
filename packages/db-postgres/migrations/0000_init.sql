CREATE SCHEMA "app";
--> statement-breakpoint
CREATE TYPE "app"."alert_channel" AS ENUM('email', 'webhook');--> statement-breakpoint
CREATE TYPE "app"."alert_type" AS ENUM('digest', 'spike', 'zero_traffic');--> statement-breakpoint
CREATE TYPE "app"."member_role" AS ENUM('admin', 'viewer');--> statement-breakpoint
CREATE TYPE "app"."salt_rotation_mode" AS ENUM('monthly', 'daily');--> statement-breakpoint
CREATE TYPE "app"."smtp_security" AS ENUM('tls', 'starttls', 'none');--> statement-breakpoint
CREATE TYPE "app"."user_role" AS ENUM('superadmin', 'admin', 'viewer');--> statement-breakpoint
CREATE TABLE "app"."alert_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"type" "app"."alert_type" NOT NULL,
	"channel" "app"."alert_channel" NOT NULL,
	"config" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_triggered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."annotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"category" text DEFAULT 'deploy' NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"website_id" uuid,
	"name" text NOT NULL,
	"scopes" text[] NOT NULL,
	"key_prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_keys_keyHash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "app"."funnels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"name" text NOT NULL,
	"steps" jsonb NOT NULL,
	"window_seconds" integer DEFAULT 86400 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "app"."system_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"setup_completed" boolean DEFAULT false NOT NULL,
	"instance_name" text DEFAULT 'Beacon' NOT NULL,
	"data_retention_days" integer DEFAULT 0 NOT NULL,
	"salt_rotation_mode" "app"."salt_rotation_mode" DEFAULT 'monthly' NOT NULL,
	"tracker_script_name" text DEFAULT 's.js' NOT NULL,
	"ingest_event_path" text DEFAULT 'e' NOT NULL,
	"previous_tracker_script_name" text,
	"previous_ingest_event_path" text,
	"accept_previous_paths" boolean DEFAULT true NOT NULL,
	"smtp_host" text,
	"smtp_port" integer DEFAULT 587 NOT NULL,
	"smtp_security" "app"."smtp_security" DEFAULT 'starttls' NOT NULL,
	"smtp_user" text,
	"smtp_password_encrypted" text,
	"mail_from" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_settings_singleton" CHECK ("app"."system_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "app"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "app"."user_role" DEFAULT 'viewer' NOT NULL,
	"totp_enabled" boolean DEFAULT false NOT NULL,
	"totp_secret_encrypted" text,
	"backup_codes_hash" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "app"."website_members" (
	"website_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "app"."member_role" DEFAULT 'viewer' NOT NULL,
	CONSTRAINT "website_members_website_id_user_id_pk" PRIMARY KEY("website_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "app"."websites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"domain" text NOT NULL,
	"allowed_hostnames" text[] DEFAULT '{}'::text[] NOT NULL,
	"excluded_paths" text[] DEFAULT '{}'::text[] NOT NULL,
	"excluded_ips" text[] DEFAULT '{}'::text[] NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"track_outbound" boolean DEFAULT false NOT NULL,
	"track_downloads" boolean DEFAULT false NOT NULL,
	"track_web_vitals" boolean DEFAULT false NOT NULL,
	"respect_dnt" boolean DEFAULT false NOT NULL,
	"public_share_id" text,
	"public_share_password_hash" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "websites_publicShareId_unique" UNIQUE("public_share_id")
);
--> statement-breakpoint
ALTER TABLE "app"."alert_rules" ADD CONSTRAINT "alert_rules_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."annotations" ADD CONSTRAINT "annotations_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."annotations" ADD CONSTRAINT "annotations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."api_keys" ADD CONSTRAINT "api_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."api_keys" ADD CONSTRAINT "api_keys_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."funnels" ADD CONSTRAINT "funnels_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."website_members" ADD CONSTRAINT "website_members_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."website_members" ADD CONSTRAINT "website_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."websites" ADD CONSTRAINT "websites_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_rules_website_id_index" ON "app"."alert_rules" USING btree ("website_id");--> statement-breakpoint
CREATE INDEX "annotations_website_id_occurred_at_index" ON "app"."annotations" USING btree ("website_id","occurred_at");--> statement-breakpoint
CREATE INDEX "api_keys_user_id_index" ON "app"."api_keys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "funnels_website_id_index" ON "app"."funnels" USING btree ("website_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "app"."sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "app"."sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "website_members_user_id_index" ON "app"."website_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "websites_owner_id_index" ON "app"."websites" USING btree ("owner_id");