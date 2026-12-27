CREATE TABLE "garment_cut" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"item" uuid NOT NULL,
	"wearer" uuid NOT NULL,
	"preparation" integer NOT NULL,
	"basis" integer NOT NULL,
	"material" uuid NOT NULL,
	"prior" uuid,
	"reason" text,
	"extra" bigint,
	"day" date NOT NULL,
	"version" integer NOT NULL,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"saved" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garment_cut_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "cut_item_identity" UNIQUE("workspace","item","id"),
	CONSTRAINT "cut_command" UNIQUE("workspace","actor","command"),
	CONSTRAINT "cut_item_event" UNIQUE("workspace","item","version"),
	CONSTRAINT "cut_snapshot_once" UNIQUE("workspace","item","preparation"),
	CONSTRAINT "cut_facts" CHECK ("garment_cut"."version">0 and ("garment_cut"."snapshot"->>'method') is not distinct from 'Hand-drafted' and jsonb_typeof("garment_cut"."snapshot")='object'
			and (("garment_cut"."prior" is null and "garment_cut"."reason" is null and "garment_cut"."extra" is null) or
			("garment_cut"."prior" is not null and "garment_cut"."prior"<>"garment_cut"."id" and trim(coalesce("garment_cut"."reason",''))<>'' and coalesce("garment_cut"."extra",0)>0)))
);
--> statement-breakpoint
ALTER TABLE "item_event" DROP CONSTRAINT "item_action";--> statement-breakpoint
ALTER TABLE "order_item" ADD COLUMN "current_cut" uuid;--> statement-breakpoint
ALTER TABLE "garment_cut" ADD CONSTRAINT "garment_cut_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preparation" ADD CONSTRAINT "preparation_cut_source" UNIQUE("workspace","item","wearer","version","basis");--> statement-breakpoint
ALTER TABLE "garment_cut" ADD CONSTRAINT "cut_preparation" FOREIGN KEY ("workspace","item","wearer","preparation","basis") REFERENCES "public"."preparation"("workspace","item","wearer","version","basis") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "garment_cut" ADD CONSTRAINT "cut_material" FOREIGN KEY ("workspace","item","material","wearer") REFERENCES "public"."customer_property"("workspace","item","id","wearer") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "garment_cut" ADD CONSTRAINT "cut_predecessor" FOREIGN KEY ("workspace","item","prior") REFERENCES "public"."garment_cut"("workspace","item","id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
CREATE UNIQUE INDEX "cut_original" ON "garment_cut" USING btree ("workspace","item") WHERE "garment_cut"."prior" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "cut_successor" ON "garment_cut" USING btree ("workspace","item","prior") WHERE "garment_cut"."prior" is not null;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "item_current_cut" FOREIGN KEY ("workspace","id","current_cut") REFERENCES "public"."garment_cut"("workspace","item","id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_action" CHECK ("item_event"."version">0 and "item_event"."action" in ('draft','book','update','hold','resume','split','add','cut','recut') and ("item_event"."action" in ('hold','recut'))=("item_event"."reason" is not null));
--> statement-breakpoint
ALTER TABLE garment_cut ENABLE ROW LEVEL SECURITY;
ALTER TABLE garment_cut FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON garment_cut TO stitch_app USING (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid
 AND EXISTS(SELECT FROM owner o WHERE (o.workspace,o.actor)=(garment_cut.workspace,current_setting('app.actor',true)) AND o.active)
) WITH CHECK (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid AND actor=current_setting('app.actor',true)
 AND EXISTS(SELECT FROM owner o WHERE (o.workspace,o.actor)=(garment_cut.workspace,garment_cut.actor) AND o.active)
 AND EXISTS(SELECT FROM order_item i JOIN work_order w ON (w.workspace,w.id)=(i.workspace,i.order_id)
    WHERE (i.workspace,i.id,i.wearer,i.sample_basis_version)=(garment_cut.workspace,garment_cut.item,garment_cut.wearer,garment_cut.basis)
      AND i.quantity=1 AND i.hold IS NULL AND w.booked IS NOT NULL AND i.current_cut IS NOT DISTINCT FROM garment_cut.prior)
);
CREATE POLICY provision ON garment_cut TO stitch_migrate USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON garment_cut TO stitch_app;
GRANT UPDATE(current_cut) ON order_item TO stitch_app;

CREATE FUNCTION public.advance_current_cut() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.current_cut IS NOT NULL AND ROW(NEW.contact,NEW.wearer,NEW.quantity) IS DISTINCT FROM ROW(OLD.contact,OLD.wearer,OLD.quantity) THEN
  RAISE EXCEPTION 'A cut piece keeps its original assignment and quantity';
 END IF;
 IF NEW.current_cut IS DISTINCT FROM OLD.current_cut AND NOT EXISTS (
   SELECT FROM public.garment_cut c WHERE (c.workspace,c.item,c.id,c.wearer)=(NEW.workspace,NEW.id,NEW.current_cut,NEW.wearer)
    AND c.prior IS NOT DISTINCT FROM OLD.current_cut
 ) THEN RAISE EXCEPTION 'Current cut must advance to its successor'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER advance_current_cut BEFORE UPDATE OF current_cut,contact,wearer,quantity ON order_item
FOR EACH ROW EXECUTE FUNCTION public.advance_current_cut();
CREATE OR REPLACE VIEW foundation_version AS SELECT 17 AS version;
