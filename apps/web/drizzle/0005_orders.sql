CREATE TABLE "item_event" (
	"workspace" uuid NOT NULL,
	"item" uuid NOT NULL,
	"version" integer NOT NULL,
	"action" text NOT NULL,
	"reason" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_event_workspace_item_version_pk" PRIMARY KEY("workspace","item","version"),
	CONSTRAINT "item_action" CHECK ("item_event"."version">0 and "item_event"."action" in ('draft','book','update','hold','resume') and ("item_event"."action"='hold')=("item_event"."reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "order_item" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"contact" uuid,
	"wearer" uuid,
	"job" text NOT NULL,
	"custom" text NOT NULL,
	"trial" date,
	"delivery" date,
	"occasion" text NOT NULL,
	"design" text NOT NULL,
	"fit" text NOT NULL,
	"cloth" text NOT NULL,
	"instructions" text NOT NULL,
	"notes" text NOT NULL,
	"hold" text,
	CONSTRAINT "order_item_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "item_identity" CHECK ("order_item"."wearer" is null or "order_item"."contact" is not null),
	CONSTRAINT "hold_reason" CHECK ("order_item"."hold" is null or length(trim("order_item"."hold")) between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "work_order" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"contact" uuid,
	"root" boolean DEFAULT true NOT NULL,
	"booking" date,
	"booked" timestamp with time zone,
	"version" integer NOT NULL,
	"saved" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_order_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "work_order_workspace_id_contact_unique" UNIQUE("workspace","id","contact"),
	CONSTRAINT "booking_identity" CHECK ("work_order"."root" and "work_order"."version">0 and ("work_order"."booked" is null or ("work_order"."contact" is not null and "work_order"."booking" is not null)))
);
--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "item" uuid;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "family" uuid GENERATED ALWAYS AS (coalesce(contact,id)) STORED;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_workspace_id_family_unique" UNIQUE("workspace","id","family");--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_event_workspace_item_order_item_workspace_id_fk" FOREIGN KEY ("workspace","item") REFERENCES "public"."order_item"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_workspace_order_id_work_order_workspace_id_fk" FOREIGN KEY ("workspace","order_id") REFERENCES "public"."work_order"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "item_contact" FOREIGN KEY ("workspace","order_id","contact") REFERENCES "public"."work_order"("workspace","id","contact") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "item_family" FOREIGN KEY ("workspace","wearer","contact") REFERENCES "public"."person"("workspace","id","family") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order" ADD CONSTRAINT "work_order_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order" ADD CONSTRAINT "work_order_workspace_contact_root_person_workspace_id_root_fk" FOREIGN KEY ("workspace","contact","root") REFERENCES "public"."person"("workspace","id","root") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_item_workspace_order_id_index" ON "order_item" USING btree ("workspace","order_id");--> statement-breakpoint
CREATE INDEX "order_item_workspace_wearer_index" ON "order_item" USING btree ("workspace","wearer");--> statement-breakpoint
CREATE INDEX "order_item_workspace_delivery_index" ON "order_item" USING btree ("workspace","delivery");--> statement-breakpoint
CREATE INDEX "order_item_workspace_trial_index" ON "order_item" USING btree ("workspace","trial");--> statement-breakpoint
CREATE INDEX "work_order_workspace_saved_index" ON "work_order" USING btree ("workspace","saved");--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_workspace_item_order_item_workspace_id_fk" FOREIGN KEY ("workspace","item") REFERENCES "public"."order_item"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachment_workspace_item_index" ON "attachment" USING btree ("workspace","item");--> statement-breakpoint

DO $$
DECLARE rel text; guard text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['work_order','order_item','item_event'] LOOP
  guard := format('workspace=nullif(current_setting(''app.workspace'',true),'''')::uuid AND EXISTS (SELECT FROM public.owner o WHERE o.workspace=%I.workspace AND o.active AND o.actor=current_setting(''app.actor'',true))',rel);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY scoped ON %I TO stitch_app USING (%s) WITH CHECK (%s)',rel,guard,guard);
  EXECUTE format('CREATE POLICY provision ON %I TO stitch_migrate USING (true) WITH CHECK (true)',rel);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON work_order,order_item,item_event TO stitch_app;
GRANT UPDATE(contact,booking,booked,version,saved) ON work_order TO stitch_app;
GRANT UPDATE(contact,wearer,job,custom,trial,delivery,occasion,design,fit,cloth,instructions,notes,hold) ON order_item TO stitch_app;
CREATE OR REPLACE VIEW foundation_version AS SELECT 6 AS version;
