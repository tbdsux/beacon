-- Custom SQL migration file, put your code below! --
-- Singleton settings row read by the dashboard and the Go ingest service.
INSERT INTO "app"."system_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Go ingest LISTENs on this channel and reloads its in-memory website/API-key/route cache.
CREATE OR REPLACE FUNCTION "app"."notify_ingest_config"() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('ingest_config_changed', TG_TABLE_NAME);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "websites_notify_ingest" AFTER INSERT OR UPDATE OR DELETE ON "app"."websites"
  FOR EACH STATEMENT EXECUTE FUNCTION "app"."notify_ingest_config"();
--> statement-breakpoint
CREATE TRIGGER "system_settings_notify_ingest" AFTER UPDATE ON "app"."system_settings"
  FOR EACH STATEMENT EXECUTE FUNCTION "app"."notify_ingest_config"();
--> statement-breakpoint
-- last_used_at bumps are deliberately excluded so key usage does not trigger reloads.
CREATE TRIGGER "api_keys_notify_ingest" AFTER INSERT OR DELETE OR UPDATE OF "scopes", "website_id", "expires_at" ON "app"."api_keys"
  FOR EACH STATEMENT EXECUTE FUNCTION "app"."notify_ingest_config"();
