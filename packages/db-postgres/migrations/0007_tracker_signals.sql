ALTER TABLE "app"."websites" ADD COLUMN "track_not_found" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."websites" ADD COLUMN "track_forms" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."websites" ADD COLUMN "track_errors" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."websites" ADD COLUMN "exclude_datacenters" boolean DEFAULT false NOT NULL;