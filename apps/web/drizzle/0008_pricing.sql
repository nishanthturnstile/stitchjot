ALTER TABLE "order_item" ADD CONSTRAINT "order_item_workspace_order_id_id_unique" UNIQUE("workspace","order_id","id");--> statement-breakpoint
CREATE TABLE "price_allocation" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"quote" uuid NOT NULL,
	"parent" uuid,
	"item" uuid NOT NULL,
	"wearer" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"amount" bigint,
	"version" integer NOT NULL,
	CONSTRAINT "price_allocation_workspace_order_id_quote_id_pk" PRIMARY KEY("workspace","order_id","quote","id"),
	CONSTRAINT "price_allocation_workspace_order_id_quote_parent_item_unique" UNIQUE("workspace","order_id","quote","parent","item"),
	CONSTRAINT "valid_share" CHECK (version>0 and quantity>0 and coalesce(amount,0)>=0)
);
--> statement-breakpoint
-- div truncates exactly. Numeric division can round before floor at bigint scale.
CREATE TABLE "price_line" (
	"workspace" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"quote" uuid NOT NULL,
	"position" integer NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"supplier" text NOT NULL,
	"unit" text NOT NULL,
	"thousandths" integer,
	"rate" bigint,
	"override" bigint,
	"amount" bigint,
	CONSTRAINT "price_line_workspace_order_id_quote_position_pk" PRIMARY KEY("workspace","order_id","quote","position"),
	CONSTRAINT "valid_line" CHECK (category in ('Stitching','Fabric','Lining','Padding','Accessories and decoration','Customisation and alteration','Other charges') and position>0 and length(description)<=120 and length(unit)<=24 and supplier in ('','Customer','Tailor')
 and coalesce(thousandths,1)>0 and coalesce(rate,0)>=0 and coalesce(override,0)>=0
 and (supplier<>'Customer' or (rate is null and override is null))
 and amount is not distinct from (case when supplier='Customer' then 0 else coalesce(override,div(thousandths::numeric*rate+500,1000)) end))
);
--> statement-breakpoint
CREATE TABLE "price_quote" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"state" text NOT NULL,
	"replaces" uuid,
	"extra_for" uuid,
	"added" boolean NOT NULL,
	"set_no" integer,
	"discount" bigint,
	"final" bigint,
	"reason" text NOT NULL,
	"total" bigint,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_quote_workspace_order_id_id_pk" PRIMARY KEY("workspace","order_id","id"),
	CONSTRAINT "price_quote_workspace_order_id_version_unique" UNIQUE("workspace","order_id","version"),
	CONSTRAINT "price_quote_workspace_order_id_replaces_unique" UNIQUE("workspace","order_id","replaces"),
	CONSTRAINT "quote_state" CHECK (version>0 and state in ('estimate','confirmed','discarded') and (state<>'discarded' or replaces is not null)
 and (extra_for is null or (added and set_no is null)) and set_no>0 is not false
 and coalesce(discount,0)>=0 and coalesce(final,0)>=0 and coalesce(total,0)>=0 and length(reason)<=500
 and (state<>'confirmed' or (total is not null and (final is not null)=(length(trim(reason))>0) and (extra_for is null or total>0))))
);
--> statement-breakpoint
CREATE TABLE "usual_rate" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"version" integer NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"unit" text NOT NULL,
	"rate" bigint NOT NULL,
	CONSTRAINT "usual_rate_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "valid_rate" CHECK (category in ('Stitching','Fabric','Lining','Padding','Accessories and decoration','Customisation and alteration','Other charges') and version>0 and rate>=0 and length(trim(description)) between 1 and 120 and length(trim(unit)) between 1 and 24)
);
--> statement-breakpoint
ALTER TABLE "price_allocation" ADD CONSTRAINT "price_allocation_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_allocation" ADD CONSTRAINT "allocation_quote" FOREIGN KEY ("workspace","order_id","quote") REFERENCES "public"."price_quote"("workspace","order_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_allocation" ADD CONSTRAINT "allocation_item" FOREIGN KEY ("workspace","order_id","item") REFERENCES "public"."order_item"("workspace","order_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_allocation" ADD CONSTRAINT "allocation_wearer" FOREIGN KEY ("workspace","wearer") REFERENCES "public"."person"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_allocation" ADD CONSTRAINT "allocation_parent" FOREIGN KEY ("workspace","order_id","quote","parent") REFERENCES "public"."price_allocation"("workspace","order_id","quote","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_line" ADD CONSTRAINT "line_quote" FOREIGN KEY ("workspace","order_id","quote") REFERENCES "public"."price_quote"("workspace","order_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_quote" ADD CONSTRAINT "price_quote_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_quote" ADD CONSTRAINT "price_quote_workspace_order_id_work_order_workspace_id_fk" FOREIGN KEY ("workspace","order_id") REFERENCES "public"."work_order"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_quote" ADD CONSTRAINT "estimate_source" FOREIGN KEY ("workspace","order_id","replaces") REFERENCES "public"."price_quote"("workspace","order_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_quote" ADD CONSTRAINT "extra_source" FOREIGN KEY ("workspace","order_id","extra_for") REFERENCES "public"."price_quote"("workspace","order_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usual_rate" ADD CONSTRAINT "usual_rate_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "root_share" ON "price_allocation" USING btree ("workspace","order_id","quote","item") WHERE parent is null;--> statement-breakpoint
CREATE INDEX "price_allocation_workspace_order_id_item_index" ON "price_allocation" USING btree ("workspace","order_id","item");--> statement-breakpoint
-- Restore can encounter children before parents in the same data-only dump.
ALTER TABLE price_quote ALTER CONSTRAINT estimate_source DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE price_quote ALTER CONSTRAINT extra_source DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE price_allocation ALTER CONSTRAINT allocation_parent DEFERRABLE INITIALLY DEFERRED;
DO $$
DECLARE rel text; guard text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['usual_rate','price_quote','price_line','price_allocation'] LOOP
  guard := format('workspace=nullif(current_setting(''app.workspace'',true),'''')::uuid AND EXISTS (SELECT FROM public.owner o WHERE o.workspace=%I.workspace AND o.active AND o.actor=current_setting(''app.actor'',true))',rel);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY scoped ON %I TO stitch_app USING (%s) WITH CHECK (%s)',rel,guard,guard);
  EXECUTE format('CREATE POLICY provision ON %I TO stitch_migrate USING (true) WITH CHECK (true)',rel);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON usual_rate,price_quote,price_line,price_allocation TO stitch_app;
GRANT UPDATE(description,category,unit,rate,version) ON usual_rate TO stitch_app;
--> statement-breakpoint
CREATE VIEW current_quote WITH (security_invoker=true) AS
 SELECT q.* FROM price_quote q WHERE q.state<>'discarded' AND NOT EXISTS
 (SELECT FROM price_quote n WHERE (n.workspace,n.order_id,n.replaces)=(q.workspace,q.order_id,q.id));
CREATE VIEW current_share WITH (security_invoker=true) AS
 SELECT a.*,q.state,q.extra_for,q.set_no FROM price_allocation a
 JOIN current_quote q ON (q.workspace,q.order_id,q.id)=(a.workspace,a.order_id,a.quote)
 WHERE NOT EXISTS (SELECT FROM price_allocation n WHERE
 (n.workspace,n.order_id,n.quote,n.parent)=(a.workspace,a.order_id,a.quote,a.id));
GRANT SELECT ON current_quote,current_share TO stitch_app;
--> statement-breakpoint
-- Write new facts before advancing the order. Once sealed, even INSERT
-- cannot extend a prior breakdown. Replacements have a new revision.
CREATE FUNCTION public.pricing_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE revision integer;
BEGIN
 IF TG_TABLE_NAME='price_line' THEN
  SELECT version INTO revision FROM public.price_quote WHERE (workspace,order_id,id)=(NEW.workspace,NEW.order_id,NEW.quote);
 ELSE revision:=NEW.version;
 END IF;
 IF NOT EXISTS(SELECT FROM public.work_order WHERE (workspace,id,version+1)=(NEW.workspace,NEW.order_id,revision)) THEN
  RAISE EXCEPTION 'Sealed pricing revision' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER line_revision BEFORE INSERT ON price_line FOR EACH ROW WHEN (current_user='stitch_app') EXECUTE FUNCTION pricing_revision();
CREATE TRIGGER quote_revision BEFORE INSERT ON price_quote FOR EACH ROW WHEN (current_user='stitch_app') EXECUTE FUNCTION pricing_revision();
CREATE TRIGGER share_revision BEFORE INSERT ON price_allocation FOR EACH ROW WHEN (current_user='stitch_app') EXECUTE FUNCTION pricing_revision();
--> statement-breakpoint
CREATE FUNCTION public.check_price_quote() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE subtotal numeric; complete boolean; roots bigint; allocated numeric; order_row public.work_order;
BEGIN
 SELECT * INTO STRICT order_row FROM public.work_order WHERE (workspace,id)=(NEW.workspace,NEW.order_id);
 IF NEW.version>order_row.version OR (NEW.state='confirmed' AND order_row.booked IS NULL)
 OR (NEW.replaces IS NOT NULL AND NOT EXISTS(SELECT FROM public.price_quote q
  WHERE (q.workspace,q.order_id,q.id)=(NEW.workspace,NEW.order_id,NEW.replaces) AND q.state='estimate' AND q.version<NEW.version))
 THEN RAISE EXCEPTION 'Invalid quote transition' USING ERRCODE='23514'; END IF;
 IF NEW.state='discarded' THEN RETURN NULL; END IF;
 SELECT sum(amount),bool_and(amount IS NOT NULL AND thousandths IS NOT NULL AND length(trim(unit))>0
  AND (supplier='Customer' OR rate IS NOT NULL OR override IS NOT NULL)
  AND (supplier='' OR category NOT IN ('Stitching','Customisation and alteration'))
  AND (NEW.extra_for IS NULL OR length(trim(description))>0)
  AND (category NOT IN ('Fabric','Lining','Padding','Accessories and decoration') OR supplier<>''))
 INTO subtotal,complete FROM public.price_line WHERE (workspace,order_id,quote)=(NEW.workspace,NEW.order_id,NEW.id);
 SELECT count(*),sum(amount) INTO roots,allocated FROM public.price_allocation
 WHERE (workspace,order_id,quote)=(NEW.workspace,NEW.order_id,NEW.id) AND parent IS NULL;
 IF roots=0 OR (NEW.set_no IS NULL)<>(roots=1)
 OR (NEW.state='confirmed' AND (complete IS NOT TRUE OR subtotal>9223372036854775807 OR subtotal<coalesce(NEW.discount,0)
  OR NEW.total IS DISTINCT FROM coalesce(NEW.final,subtotal-coalesce(NEW.discount,0)) OR allocated IS DISTINCT FROM NEW.total))
 THEN RAISE EXCEPTION 'Invalid quote breakdown' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER price_breakdown AFTER INSERT ON price_quote DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION check_price_quote();
--> statement-breakpoint
CREATE FUNCTION public.check_share() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE q public.price_quote; old_share public.price_allocation;
BEGIN
 SELECT * INTO STRICT q FROM public.price_quote WHERE (workspace,order_id,id)=(NEW.workspace,NEW.order_id,NEW.quote);
 IF q.state='discarded' OR (q.state='confirmed' AND NEW.amount IS NULL)
 OR (NEW.parent IS NULL AND NEW.version<>q.version)
 OR NOT EXISTS(SELECT FROM public.work_order WHERE (workspace,id)=(NEW.workspace,NEW.order_id) AND version>=NEW.version)
 THEN RAISE EXCEPTION 'Invalid share' USING ERRCODE='23514'; END IF;
 IF NEW.parent IS NOT NULL THEN
  SELECT * INTO STRICT old_share FROM public.price_allocation WHERE
    (workspace,order_id,quote,id)=(NEW.workspace,NEW.order_id,NEW.quote,NEW.parent);
  IF q.state<>'confirmed' OR old_share.version>=NEW.version OR old_share.wearer<>NEW.wearer
   OR NOT (SELECT count(*)=2 AND sum(amount)=old_share.amount AND sum(quantity)=old_share.quantity
    AND bool_and(version=NEW.version) AND bool_or(item=old_share.item)
    AND bool_and(item=old_share.item OR (quantity=1 AND amount=old_share.amount/old_share.quantity))
    FROM public.price_allocation WHERE (workspace,order_id,quote,parent)=(NEW.workspace,NEW.order_id,NEW.quote,NEW.parent))
  THEN RAISE EXCEPTION 'Invalid partition' USING ERRCODE='23514'; END IF;
 END IF;
 IF EXISTS(SELECT FROM public.current_share a WHERE (a.workspace,a.order_id,a.quote,a.id)=(NEW.workspace,NEW.order_id,NEW.quote,NEW.id)) THEN
  IF (SELECT count(*) FROM public.current_share a WHERE
   (a.workspace,a.order_id,a.item)=(NEW.workspace,NEW.order_id,NEW.item) AND a.state='estimate')>1
   OR (q.extra_for IS NULL AND (SELECT count(*) FROM public.current_share a WHERE
   (a.workspace,a.order_id,a.item)=(NEW.workspace,NEW.order_id,NEW.item) AND a.extra_for IS NULL)<>1)
   OR (q.extra_for IS NOT NULL AND NOT EXISTS(SELECT FROM public.current_share a WHERE
    (a.workspace,a.order_id,a.item,a.quote)=(NEW.workspace,NEW.order_id,NEW.item,q.extra_for) AND a.state='confirmed' AND a.extra_for IS NULL))
  THEN RAISE EXCEPTION 'Overlapping or unlinked charge' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER conserved_share AFTER INSERT ON price_allocation DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION check_share();
--> statement-breakpoint
CREATE FUNCTION public.check_price_members() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT FROM public.current_share a JOIN public.order_item i
 ON (i.workspace,i.order_id,i.id)=(a.workspace,a.order_id,a.item)
 WHERE (a.workspace,a.order_id)=(NEW.workspace,NEW.order_id) AND (
  (i.wearer,i.quantity) IS DISTINCT FROM (a.wearer,a.quantity)
  OR (a.set_no IS NOT NULL AND (i.set_no IS DISTINCT FROM a.set_no OR EXISTS(
   SELECT FROM public.order_item m WHERE (m.workspace,m.order_id,m.set_no)=(a.workspace,a.order_id,a.set_no)
   AND NOT EXISTS (SELECT FROM public.current_share s WHERE
    (s.workspace,s.order_id,s.quote,s.item)=(m.workspace,m.order_id,a.quote,m.id))
  ))))
 ) THEN RAISE EXCEPTION 'Pricing membership changed' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER priced_item AFTER INSERT OR UPDATE ON order_item DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION check_price_members();
CREATE CONSTRAINT TRIGGER priced_members AFTER INSERT ON price_quote DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION check_price_members();
-- The new split item must match the same wearer and count even if a
-- writer attempts to append replacement rows without updating order_item.
CREATE CONSTRAINT TRIGGER replacement_members AFTER INSERT ON price_allocation DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (NEW.parent IS NOT NULL) EXECUTE FUNCTION check_price_members();
CREATE OR REPLACE VIEW foundation_version AS SELECT 9 AS version;
