CREATE TABLE "fitting" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"item" uuid NOT NULL,
	"contact" uuid NOT NULL,
	"wearer" uuid NOT NULL,
	"cut_item" uuid,
	"cut" uuid,
	"replaces" uuid,
	"quote" uuid,
	"kind" text NOT NULL,
	"day" date NOT NULL,
	"version" integer NOT NULL,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	"facts" jsonb NOT NULL,
	CONSTRAINT "fitting_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "fitting_identity" UNIQUE("workspace","item","wearer","id"),
	CONSTRAINT "fitting_version" UNIQUE("workspace","order_id","version"),
	CONSTRAINT "fitting_successor" UNIQUE("workspace","item","replaces"),
	CONSTRAINT "fitting_record" CHECK ("fitting"."kind" in ('fitting','feedback') and "fitting"."version">0
			and ("fitting"."cut_item" is null)=("fitting"."cut" is null) and "fitting"."replaces" is distinct from "fitting"."id"
			and jsonb_typeof("fitting"."facts")='object')
);
--> statement-breakpoint
CREATE TABLE "repeat_work" (
	"workspace" uuid NOT NULL,
	"item" uuid NOT NULL,
	"contact" uuid NOT NULL,
	"wearer" uuid NOT NULL,
	"source" uuid NOT NULL,
	"cut" uuid NOT NULL,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	CONSTRAINT "repeat_work_workspace_item_pk" PRIMARY KEY("workspace","item"),
	CONSTRAINT "repeat_distinct" CHECK ("repeat_work"."source"<>"repeat_work"."item")
);
--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "fitting" uuid;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "free_fix_days" integer;--> statement-breakpoint
ALTER TABLE "fitting" ADD CONSTRAINT "fitting_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitting" ADD CONSTRAINT "fitting_piece" FOREIGN KEY ("workspace","item","contact","wearer") REFERENCES "public"."order_item"("workspace","id","contact","wearer") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitting" ADD CONSTRAINT "fitting_order" FOREIGN KEY ("workspace","order_id","item") REFERENCES "public"."order_item"("workspace","order_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitting" ADD CONSTRAINT "fitting_cut" FOREIGN KEY ("workspace","cut_item","cut") REFERENCES "public"."garment_cut"("workspace","item","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitting" ADD CONSTRAINT "fitting_prior" FOREIGN KEY ("workspace","item","wearer","replaces") REFERENCES "public"."fitting"("workspace","item","wearer","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitting" ADD CONSTRAINT "fitting_quote" FOREIGN KEY ("workspace","order_id","quote") REFERENCES "public"."price_quote"("workspace","order_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitting" ADD CONSTRAINT "fitting_receipt" FOREIGN KEY ("workspace","actor","command") REFERENCES "public"."receipt"("workspace","actor","command") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repeat_work" ADD CONSTRAINT "repeat_work_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repeat_work" ADD CONSTRAINT "repeat_piece" FOREIGN KEY ("workspace","item","contact","wearer") REFERENCES "public"."order_item"("workspace","id","contact","wearer") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repeat_work" ADD CONSTRAINT "repeat_source" FOREIGN KEY ("workspace","source","contact","wearer") REFERENCES "public"."order_item"("workspace","id","contact","wearer") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repeat_work" ADD CONSTRAINT "repeat_cut" FOREIGN KEY ("workspace","source","cut") REFERENCES "public"."garment_cut"("workspace","item","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repeat_work" ADD CONSTRAINT "repeat_receipt" FOREIGN KEY ("workspace","actor","command") REFERENCES "public"."receipt"("workspace","actor","command") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "photo_fitting" FOREIGN KEY ("workspace","item","subject","fitting") REFERENCES "public"."fitting"("workspace","item","wearer","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "photo_fitting_item" CHECK ("attachment"."fitting" is null or ("attachment"."item" is not null and "attachment"."article" is null));--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "valid_free_fix" CHECK ("workspace"."free_fix_days" >= 0);
--> statement-breakpoint
ALTER TABLE fitting ALTER CONSTRAINT fitting_receipt DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE fitting ALTER CONSTRAINT fitting_prior DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE repeat_work ALTER CONSTRAINT repeat_receipt DEFERRABLE INITIALLY DEFERRED;
GRANT UPDATE(free_fix_days) ON workspace TO stitch_app;

DO $$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['fitting','repeat_work'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY scoped ON %I TO stitch_app USING
   (workspace=nullif(current_setting(''app.workspace'',true),'''')::uuid AND EXISTS
    (SELECT FROM public.owner o WHERE o.workspace=%I.workspace AND o.active AND o.actor=current_setting(''app.actor'',true)))
   WITH CHECK (workspace=nullif(current_setting(''app.workspace'',true),'''')::uuid AND actor=current_setting(''app.actor'',true)
    AND EXISTS (SELECT FROM public.owner o WHERE o.workspace=%I.workspace AND o.active AND o.actor=current_setting(''app.actor'',true)))',rel,rel,rel);
  EXECUTE format('CREATE POLICY provision ON %I TO stitch_migrate USING(true) WITH CHECK(true)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO stitch_app',rel);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.fitting_integrity(f public.fitting) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(
  SELECT FROM public.order_item i JOIN public.work_order o ON (o.workspace,o.id)=(i.workspace,i.order_id)
  JOIN public.receipt r ON (r.workspace,r.actor,r.command)=(f.workspace,f.actor,f.command)
  WHERE (i.workspace,i.id)=(f.workspace,f.item) AND i.quantity=1 AND o.booked IS NOT NULL
   AND (r.resource,r.version,r.operation)=(o.id,f.version,'order:fitting') AND f.version<=o.version
   AND f.day>=o.booking AND f.kind=f.facts->>'kind'
   AND (NOT f.facts ? 'preference' OR (f.cut_item=i.id AND f.facts->>'cause' IN ('Wearer preference','Pattern correction')
    AND coalesce(f.facts->>'outcome','')<>'' AND (f.facts->>'delta')::numeric<>0))
   AND (f.cut IS NULL OR EXISTS(SELECT FROM public.garment_cut c
    WHERE (c.workspace,c.item,c.id,c.wearer)=(f.workspace,f.cut_item,f.cut,f.wearer) AND c.day<=f.day))
   AND (i.job IN ('Alteration','Saree fall','Dupatta finishing','Other service') OR (f.cut IS NOT NULL AND f.cut_item=i.id))
   AND (f.replaces IS NULL OR EXISTS(SELECT FROM public.fitting p
    WHERE (p.workspace,p.item,p.id)=(f.workspace,f.item,f.replaces) AND p.version<f.version
     AND (p.kind,p.day,p.cut) IS NOT DISTINCT FROM (f.kind,f.day,f.cut)))
   AND (f.kind<>'feedback' OR (i.progress='Delivered' AND EXISTS(
    SELECT FROM public.item_event e WHERE (e.workspace,e.item)=(i.workspace,i.id)
     AND e.action='deliver' AND e.day<=f.day AND e.version<f.version)))
   AND (f.quote IS NOT NULL)=(coalesce(f.facts->>'charge','')='Agreed charge')
   AND (f.quote IS NULL OR EXISTS(
    SELECT FROM public.price_quote q JOIN public.price_allocation a ON (a.workspace,a.order_id,a.quote)=(q.workspace,q.order_id,q.id)
    WHERE (q.workspace,q.order_id,q.id,a.item)=(f.workspace,f.order_id,f.quote,f.item)
     AND q.state='confirmed' AND a.version<f.version))
 )
$$;
CREATE FUNCTION public.repeat_integrity(w public.repeat_work) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(
  SELECT FROM public.order_item i JOIN public.receipt r
   ON (r.workspace,r.actor,r.command)=(w.workspace,w.actor,w.command)
  JOIN public.garment_cut c ON (c.workspace,c.item,c.id)=(w.workspace,w.source,w.cut)
  WHERE (i.workspace,i.id)=(w.workspace,w.item) AND c.wearer=w.wearer
   AND (r.resource,r.version,r.operation)=(i.order_id,1,'order:repeat')
 )
$$;
CREATE FUNCTION public.check_fitting_record() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='fitting' THEN
  IF NOT public.fitting_integrity(NEW) THEN
   RAISE EXCEPTION 'Invalid fitting evidence' USING ERRCODE='23514';
  END IF;
 ELSIF NOT public.repeat_integrity(NEW) THEN
  RAISE EXCEPTION 'Invalid repeat garment source' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER fitting_history AFTER INSERT ON fitting DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION public.check_fitting_record();
CREATE CONSTRAINT TRIGGER repeat_history AFTER INSERT ON repeat_work DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION public.check_fitting_record();
CREATE OR REPLACE VIEW foundation_version AS SELECT 21 AS version;
--> statement-breakpoint
CREATE FUNCTION public.prepared_fittings_match(p public.preparation) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS(
  SELECT FROM jsonb_array_elements(coalesce(p.data->'adjustments','[]'::jsonb)) adjustment
  WHERE NOT EXISTS (
   SELECT FROM public.repeat_work r JOIN public.fitting f
    ON (f.workspace,f.item,f.wearer,f.cut)=(r.workspace,r.source,r.wearer,r.cut)
   WHERE (r.workspace,r.item,r.wearer)=(p.workspace,p.item,p.wearer)
    AND f.id::text=adjustment->>'fitting' AND f.facts ? 'preference'
    AND split_part(f.facts->'preference'->>'key','/',1)=adjustment->>'key'
    AND (adjustment->>'target')::numeric IS NOT DISTINCT FROM
      ((adjustment->>'base')::numeric+(adjustment->>'applied')::numeric)
    AND ((adjustment->>'applied')::numeric=0 OR
      (p.data->'design'->>(adjustment->>'key'))::numeric=(adjustment->>'target')::numeric)
  )
 )
$$;
CREATE FUNCTION public.guard_prepared_fittings() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT public.prepared_fittings_match(NEW) THEN
  RAISE EXCEPTION 'Invalid fitting adjustment for preparation' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER preparation_fitting AFTER INSERT ON preparation DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION public.guard_prepared_fittings();
CREATE FUNCTION public.fitting_integrity_ready() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT (SELECT count(*) FROM pg_class WHERE oid IN ('public.fitting'::regclass,'public.repeat_work'::regclass)
  AND relrowsecurity AND relforcerowsecurity AND has_table_privilege('stitch_app',oid,'SELECT')
  AND has_table_privilege('stitch_app',oid,'INSERT') AND NOT has_any_column_privilege('stitch_app',oid,'UPDATE')
  AND NOT has_table_privilege('stitch_app',oid,'DELETE,TRUNCATE'))=2
 AND (SELECT count(*) FROM pg_trigger WHERE (tgrelid,tgname) IN
  (('public.fitting'::regclass,'fitting_history'),('public.repeat_work'::regclass,'repeat_history'),
   ('public.preparation'::regclass,'preparation_fitting')) AND tgenabled IN ('O','A'))=3
 AND has_column_privilege('stitch_app','public.workspace','free_fix_days','UPDATE')
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.first_work_day(target_workspace uuid, target_order uuid) RETURNS date
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT min(fact.day) FROM public.order_item i
 JOIN LATERAL (
   SELECT e.day FROM public.item_event e WHERE (e.workspace,e.item)=(i.workspace,i.id)
     AND e.day IS NOT NULL AND e.action<>'repair'
   UNION ALL
   SELECT c.day FROM public.garment_cut c WHERE (c.workspace,c.item)=(i.workspace,i.id)
   UNION ALL
   SELECT f.day FROM public.fitting f WHERE (f.workspace,f.item)=(i.workspace,i.id)
 ) fact ON true WHERE (i.workspace,i.order_id)=(target_workspace,target_order)
$$;
