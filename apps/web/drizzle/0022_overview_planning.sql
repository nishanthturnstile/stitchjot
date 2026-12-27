ALTER TABLE "workspace" ADD COLUMN "weekly_capacity" integer;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "delivery_buffer_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "valid_weekly_capacity" CHECK ("workspace"."weekly_capacity" between 1 and 100000);--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "valid_delivery_buffer" CHECK ("workspace"."delivery_buffer_days" between 0 and 36500);
--> statement-breakpoint
GRANT UPDATE(weekly_capacity,delivery_buffer_days) ON workspace TO stitch_app;
CREATE OR REPLACE VIEW foundation_version AS SELECT 22 AS version;
