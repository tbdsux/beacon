ALTER TYPE "app"."alert_type" ADD VALUE 'metric';--> statement-breakpoint
CREATE TABLE "app"."goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."alert_rules" ADD COLUMN "goal_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."goals" ADD CONSTRAINT "goals_website_id_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "app"."websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goals_website_id_index" ON "app"."goals" USING btree ("website_id");--> statement-breakpoint
ALTER TABLE "app"."alert_rules" ADD CONSTRAINT "alert_rules_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "app"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_rules_goal_id_index" ON "app"."alert_rules" USING btree ("goal_id");