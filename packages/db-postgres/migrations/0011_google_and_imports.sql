CREATE TYPE "app"."google_service" AS ENUM('analytics', 'search_console');--> statement-breakpoint
CREATE TYPE "app"."import_source" AS ENUM('ga4', 'plausible', 'umami');--> statement-breakpoint
CREATE TYPE "app"."import_status" AS ENUM('pending', 'running', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "app"."google_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"service" "app"."google_service" NOT NULL,
	"refresh_token_encrypted" text NOT NULL,
	"needs_reconnect" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_connections_websiteId_service_unique" UNIQUE("website_id","service")
);
--> statement-breakpoint
CREATE TABLE "app"."imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"source" "app"."import_source" NOT NULL,
	"label" text NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"secret_encrypted" text,
	"status" "app"."import_status" DEFAULT 'pending' NOT NULL,
	"cursor" integer DEFAULT 0 NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"resume_at" timestamp with time zone,
	"error" text,
	"rows_imported" bigint DEFAULT 0 NOT NULL,
	"rows_skipped" bigint DEFAULT 0 NOT NULL,
	"issues" text[] DEFAULT '{}'::text[] NOT NULL,
	"start_date" date,
	"end_date" date,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "imports_progress_range" CHECK ("app"."imports"."progress" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "app"."search_console_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"site_url" text NOT NULL,
	"last_synced_at" timestamp with time zone,
	"progress" integer,
	"resume_at" timestamp with time zone,
	"error" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "search_console_links_websiteId_unique" UNIQUE("website_id")
);
--> statement-breakpoint
ALTER TABLE "app"."system_settings" ADD COLUMN "google_client_id" text;--> statement-breakpoint
ALTER TABLE "app"."system_settings" ADD COLUMN "google_client_secret_encrypted" text;--> statement-breakpoint
ALTER TABLE "app"."google_connections" ADD CONSTRAINT "google_connections_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."google_connections" ADD CONSTRAINT "google_connections_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."imports" ADD CONSTRAINT "imports_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."imports" ADD CONSTRAINT "imports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."search_console_links" ADD CONSTRAINT "search_console_links_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."search_console_links" ADD CONSTRAINT "search_console_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "google_connections_created_by_index" ON "app"."google_connections" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "imports_website_id_created_at_index" ON "app"."imports" USING btree ("website_id","created_at");--> statement-breakpoint
CREATE INDEX "imports_created_by_index" ON "app"."imports" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "imports_one_active_per_website" ON "app"."imports" USING btree ("website_id") WHERE "app"."imports"."status" IN ('pending', 'running');--> statement-breakpoint
CREATE INDEX "search_console_links_created_by_index" ON "app"."search_console_links" USING btree ("created_by");