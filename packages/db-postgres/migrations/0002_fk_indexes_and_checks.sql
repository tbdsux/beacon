CREATE INDEX "annotations_created_by_index" ON "app"."annotations" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "api_keys_website_id_index" ON "app"."api_keys" USING btree ("website_id");--> statement-breakpoint
ALTER TABLE "app"."funnels" ADD CONSTRAINT "funnels_window_seconds_positive" CHECK ("app"."funnels"."window_seconds" > 0);--> statement-breakpoint
ALTER TABLE "app"."system_settings" ADD CONSTRAINT "system_settings_data_retention_days_nonnegative" CHECK ("app"."system_settings"."data_retention_days" >= 0);--> statement-breakpoint
ALTER TABLE "app"."system_settings" ADD CONSTRAINT "system_settings_smtp_port_range" CHECK ("app"."system_settings"."smtp_port" BETWEEN 1 AND 65535);--> statement-breakpoint
ALTER TABLE "app"."users" ADD CONSTRAINT "users_email_lowercase" CHECK ("app"."users"."email" = lower("app"."users"."email"));