CREATE TABLE "customer_property" (
	"workspace" uuid NOT NULL,
	"item" uuid NOT NULL,
	"contact" uuid NOT NULL,
	"wearer" uuid NOT NULL,
	"id" uuid NOT NULL,
	"owner" uuid NOT NULL,
	"kind" text NOT NULL,
	"tag" text NOT NULL,
	"received" date NOT NULL,
	"condition" text NOT NULL,
	"assessment" jsonb,
	"returned" date,
	"outcome" text,
	"version" integer NOT NULL,
	CONSTRAINT "customer_property_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "customer_property_workspace_item_id_owner_unique" UNIQUE("workspace","item","id","owner"),
	CONSTRAINT "article_intake" CHECK ("customer_property"."kind" in ('Cloth','Saree','Sample garment','Leftovers') and length(trim("customer_property"."tag")) between 1 and 80 and length(trim("customer_property"."condition")) between 1 and 300 and "customer_property"."version">0),
	CONSTRAINT "article_return" CHECK (("customer_property"."returned" is null)=("customer_property"."outcome" is null) and "customer_property"."returned">="customer_property"."received" and length(trim("customer_property"."outcome")) between 1 and 300)
);
--> statement-breakpoint
CREATE TABLE "item_supply" (
	"workspace" uuid NOT NULL,
	"item" uuid NOT NULL,
	"contact" uuid NOT NULL,
	"wearer" uuid NOT NULL,
	"name" text NOT NULL,
	"provider" text NOT NULL,
	"state" text NOT NULL,
	CONSTRAINT "item_supply_workspace_item_name_pk" PRIMARY KEY("workspace","item","name"),
	CONSTRAINT "supply_details" CHECK (length(trim("item_supply"."name")) between 1 and 80 and "item_supply"."state" in ('Received','Still needed','Not needed') and "item_supply"."provider" in ('Customer','Tailor','') and ("item_supply"."state"='Not needed')=("item_supply"."provider"=''))
);
--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_workspace_id_contact_wearer_unique" UNIQUE("workspace","id","contact","wearer");--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "article" uuid;--> statement-breakpoint
ALTER TABLE "customer_property" ADD CONSTRAINT "article_item" FOREIGN KEY ("workspace","item","contact","wearer") REFERENCES "public"."order_item"("workspace","id","contact","wearer") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_property" ADD CONSTRAINT "article_owner" FOREIGN KEY ("workspace","owner","contact") REFERENCES "public"."person"("workspace","id","family") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_supply" ADD CONSTRAINT "supply_item" FOREIGN KEY ("workspace","item","contact","wearer") REFERENCES "public"."order_item"("workspace","id","contact","wearer") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_property_workspace_returned_index" ON "customer_property" USING btree ("workspace","returned");--> statement-breakpoint
CREATE UNIQUE INDEX "active_tag" ON "customer_property" USING btree ("workspace","item",lower("tag")) WHERE "customer_property"."returned" is null;--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "photo_article" FOREIGN KEY ("workspace","item","article","subject") REFERENCES "public"."customer_property"("workspace","item","id","owner") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "photo_article_item" CHECK ("attachment"."article" is null or "attachment"."item" is not null);
--> statement-breakpoint

DO $$
DECLARE rel text; guard text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['customer_property','item_supply'] LOOP
  guard := format('workspace=nullif(current_setting(''app.workspace'',true),'''')::uuid AND EXISTS (SELECT FROM public.owner o WHERE o.workspace=%I.workspace AND o.active AND o.actor=current_setting(''app.actor'',true))',rel);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY scoped ON %I TO stitch_app USING (%s) WITH CHECK (%s)',rel,guard,guard);
  EXECUTE format('CREATE POLICY provision ON %I TO stitch_migrate USING (true) WITH CHECK (true)',rel);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON customer_property,item_supply TO stitch_app;
GRANT UPDATE(assessment,returned,outcome) ON customer_property TO stitch_app;
GRANT UPDATE(provider,state) ON item_supply TO stitch_app;

-- An intake is permanent. Once returned, even its assessment is historical.
CREATE FUNCTION guard_returned_article() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.returned IS NOT NULL THEN RAISE EXCEPTION 'Article already returned' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER returned_article BEFORE UPDATE ON customer_property FOR EACH ROW EXECUTE FUNCTION guard_returned_article();
CREATE OR REPLACE VIEW foundation_version AS SELECT 11 AS version;
