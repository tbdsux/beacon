-- Custom SQL migration file, put your code below! --
-- Ingest's API-key cache also depends on memberships (keys of website admins) and user roles
-- (superadmin keys), so changes there reload it now instead of on the next 30s poll.
CREATE TRIGGER "website_members_notify_ingest" AFTER INSERT OR UPDATE OR DELETE ON "app"."website_members"
  FOR EACH STATEMENT EXECUTE FUNCTION "app"."notify_ingest_config"();
--> statement-breakpoint
CREATE TRIGGER "users_notify_ingest" AFTER UPDATE OF "role" OR DELETE ON "app"."users"
  FOR EACH STATEMENT EXECUTE FUNCTION "app"."notify_ingest_config"();
