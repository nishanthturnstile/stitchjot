ALTER TABLE "item_event" DROP CONSTRAINT "item_action";--> statement-breakpoint
ALTER TABLE "item_event" ADD COLUMN "day" date;--> statement-breakpoint
ALTER TABLE "item_event" ADD COLUMN "checks" text[];--> statement-breakpoint
ALTER TABLE "item_event" ADD COLUMN "fee" bigint;--> statement-breakpoint
ALTER TABLE "item_event" ADD COLUMN "disposition" text;--> statement-breakpoint
ALTER TABLE "order_item" ADD COLUMN "progress" text;--> statement-breakpoint
ALTER TABLE "order_item" ADD COLUMN "repair_of" uuid;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "item_repair_source" FOREIGN KEY ("workspace","repair_of","contact","wearer") REFERENCES "public"."order_item"("workspace","id","contact","wearer") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "item_cancel_once" ON "item_event" USING btree ("workspace","item") WHERE "item_event"."action"='cancel';--> statement-breakpoint
CREATE UNIQUE INDEX "item_deliver_once" ON "item_event" USING btree ("workspace","item") WHERE "item_event"."action"='deliver';--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "event_lifecycle" CHECK (("item_event"."day" is not null)=("item_event"."action" in ('stitch','trial','ready','restitch','retry-trial','deliver','cancel','repair')) and
			("item_event"."checks" is not null)=("item_event"."action"='ready') and
			("item_event"."checks" is null or (cardinality("item_event"."checks")=6 and array_position("item_event"."checks",null) is null and
			"item_event"."checks"<@array['Checked','Not applicable']::text[])) and
			("item_event"."fee" is not null)=("item_event"."action"='cancel') and ("item_event"."disposition" is not null)=("item_event"."action"='cancel') and
			("item_event"."fee" is null or "item_event"."fee">=0) and
			("item_event"."disposition" is null or "item_event"."disposition" in ('No deposit','Keep on this order','Refund separately','Credit separately')));--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_action" CHECK ("item_event"."version">0 and "item_event"."action" in ('draft','book','update','hold','resume','split','add','cut','recut','stitch','trial','ready','restitch','retry-trial','deliver','cancel','repair') and ("item_event"."action" in ('hold','recut','restitch','retry-trial','cancel'))=("item_event"."reason" is not null));--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "item_repair" CHECK ("order_item"."repair_of" is null or ("order_item"."repair_of"<>"order_item"."id" and "order_item"."contact" is not null and "order_item"."wearer" is not null));--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "item_progress" CHECK ("order_item"."progress" is null or ("order_item"."progress" in ('Stitching','Trial','Ready','Delivered','Cancelled') and
			("order_item"."progress"='Cancelled' or "order_item"."quantity"=1) and
			("order_item"."progress" not in ('Delivered','Cancelled') or "order_item"."hold" is null)));
--> statement-breakpoint
GRANT UPDATE(progress) ON order_item TO stitch_app;
--> statement-breakpoint
CREATE OR REPLACE VIEW order_money WITH (security_invoker=true) AS
 SELECT o.workspace,o.id AS order_id,
   CASE WHEN a.charges IS NOT NULL OR c.fees IS NOT NULL THEN coalesce(a.charges,0)+coalesce(c.fees,0) END AS charges,
   coalesce(a.pending,false) OR a.covered < (SELECT count(*) FROM order_item i
     WHERE (i.workspace,i.order_id)=(o.workspace,o.id) AND i.progress IS DISTINCT FROM 'Cancelled') AS incomplete,
   p.received,p.returned,p.credits,p.entries
 FROM work_order o
 CROSS JOIN LATERAL (
   SELECT sum(s.amount) FILTER(WHERE s.state='confirmed') AS charges,
    count(DISTINCT s.item) FILTER(WHERE s.state='confirmed' AND s.extra_for IS NULL) AS covered,
    bool_or(s.state='estimate') AS pending
   FROM current_share s JOIN order_item i ON (i.workspace,i.order_id,i.id)=(s.workspace,s.order_id,s.item)
   WHERE (s.workspace,s.order_id)=(o.workspace,o.id) AND i.progress IS DISTINCT FROM 'Cancelled'
 ) a
 CROSS JOIN LATERAL (
   SELECT sum(e.fee) AS fees FROM order_item i
   JOIN item_event e ON (e.workspace,e.item)=(i.workspace,i.id) AND e.action='cancel'
   WHERE (i.workspace,i.order_id)=(o.workspace,o.id) AND i.progress='Cancelled'
 ) c
 CROSS JOIN LATERAL (
   SELECT coalesce(sum(amount) FILTER(WHERE kind='receipt'),0) AS received,
    -coalesce(sum(amount) FILTER(WHERE kind='refund'),0) AS returned,
    coalesce(sum(amount) FILTER(WHERE kind='credit'),0) AS credits,
    count(*) AS entries FROM payment WHERE (workspace,order_id)=(o.workspace,o.id)
 ) p;
--> statement-breakpoint
CREATE FUNCTION public.guard_piece_progress() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE step text;
BEGIN
 IF TG_OP='INSERT' THEN
  IF current_user='stitch_restore' THEN RETURN NEW; END IF;
  IF NEW.progress IS NOT NULL OR (NEW.repair_of IS NOT NULL AND (NEW.job NOT IN ('Alteration','Saree fall','Dupatta finishing','Other service')
   OR NOT EXISTS (SELECT FROM public.order_item source
    WHERE (source.workspace,source.id,source.contact,source.wearer)=(NEW.workspace,NEW.repair_of,NEW.contact,NEW.wearer)
      AND source.progress='Delivered')))
  THEN RAISE EXCEPTION 'New work must start fresh and repairs require a delivered source'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.progress IN ('Delivered','Cancelled') AND NEW IS DISTINCT FROM OLD THEN
  RAISE EXCEPTION 'A closed piece is immutable';
 END IF;
 IF OLD.repair_of IS DISTINCT FROM NEW.repair_of OR (NEW.repair_of IS NOT NULL AND NEW.job NOT IN ('Alteration','Saree fall','Dupatta finishing','Other service')) THEN
  RAISE EXCEPTION 'A repair keeps its source and service type';
 END IF;
 IF OLD.progress IS NOT NULL AND ROW(NEW.contact,NEW.wearer,NEW.job,NEW.quantity) IS DISTINCT FROM ROW(OLD.contact,OLD.wearer,OLD.job,OLD.quantity) THEN
  RAISE EXCEPTION 'Progressed work keeps its wearer, work and count';
 END IF;
 IF NEW.current_cut IS DISTINCT FROM OLD.current_cut AND OLD.progress='Ready' THEN
  RAISE EXCEPTION 'Return ready work to stitching or trial before a re-cut';
 END IF;
 -- Repeated trials can append another event without moving the stage.
 SELECT e.action INTO step FROM public.work_order w
 JOIN public.item_event e ON (e.workspace,e.item,e.version)=(NEW.workspace,NEW.id,w.version+1)
 WHERE (w.workspace,w.id)=(NEW.workspace,NEW.order_id) AND w.booked IS NOT NULL AND e.day>=w.booking;
 IF NEW.progress IS DISTINCT FROM OLD.progress AND NOT coalesce(
  CASE step
   WHEN 'stitch' THEN NEW.progress='Stitching' AND (OLD.progress='Trial' OR
    (OLD.progress IS NULL AND (OLD.current_cut IS NOT NULL OR OLD.job IN ('Alteration','Saree fall','Dupatta finishing','Other service'))))
   WHEN 'trial' THEN NEW.progress='Trial' AND OLD.progress='Stitching'
   WHEN 'ready' THEN NEW.progress='Ready' AND OLD.progress='Stitching'
   WHEN 'restitch' THEN NEW.progress='Stitching' AND OLD.progress='Ready'
   WHEN 'retry-trial' THEN NEW.progress='Trial' AND OLD.progress='Ready'
   WHEN 'deliver' THEN NEW.progress='Delivered' AND OLD.progress='Ready'
   WHEN 'cancel' THEN NEW.progress='Cancelled' AND OLD.progress IS DISTINCT FROM 'Delivered'
   ELSE false END AND (step='cancel' OR OLD.hold IS NULL),false)
 THEN RAISE EXCEPTION 'Invalid piece stage transition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_piece_progress BEFORE INSERT OR UPDATE ON order_item
 FOR EACH ROW EXECUTE FUNCTION public.guard_piece_progress();
--> statement-breakpoint
CREATE FUNCTION public.check_piece_event() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS (
  SELECT FROM public.order_item i JOIN public.work_order w ON (w.workspace,w.id)=(i.workspace,i.order_id)
  JOIN public.receipt r ON (r.workspace,r.resource,r.version)=(w.workspace,w.id,NEW.version)
  WHERE (i.workspace,i.id)=(NEW.workspace,NEW.item) AND w.version>=NEW.version
    AND r.operation='order:'||CASE WHEN NEW.action IN ('deliver','cancel','repair') THEN NEW.action ELSE 'progress' END
    AND (NEW.action<>'repair' OR i.repair_of IS NOT NULL)
    AND (NEW.action='repair' OR w.booked IS NOT NULL)
    AND (NEW.action NOT IN ('deliver','cancel') OR i.progress=CASE WHEN NEW.action='deliver' THEN 'Delivered' ELSE 'Cancelled' END)
 ) THEN RAISE EXCEPTION 'Piece event requires its saved order action'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER piece_event_integrity AFTER INSERT ON item_event DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (NEW.day IS NOT NULL) EXECUTE FUNCTION public.check_piece_event();
--> statement-breakpoint
ALTER POLICY scoped ON garment_cut WITH CHECK (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid AND actor=current_setting('app.actor',true)
 AND EXISTS(SELECT FROM owner o WHERE (o.workspace,o.actor)=(garment_cut.workspace,garment_cut.actor) AND o.active)
 AND EXISTS(SELECT FROM order_item i JOIN work_order w ON (w.workspace,w.id)=(i.workspace,i.order_id)
    WHERE (i.workspace,i.id,i.wearer,i.sample_basis_version)=(garment_cut.workspace,garment_cut.item,garment_cut.wearer,garment_cut.basis)
      AND i.quantity=1 AND i.hold IS NULL AND w.booked IS NOT NULL AND i.current_cut IS NOT DISTINCT FROM garment_cut.prior
      AND coalesce(i.progress,'') NOT IN ('Ready','Delivered','Cancelled'))
);
--> statement-breakpoint
-- Validate new credits against active charges at write time. Later cancellations
-- and restores preserve earlier valid settlements against their original agreements.
CREATE OR REPLACE FUNCTION public.payment_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 -- Rehearsal loads historical revisions against the final order version.
 -- The deferred checks below apply to every role, including restore.
 IF current_user='stitch_restore' THEN RETURN NEW; END IF;
 IF NOT EXISTS(
  SELECT FROM public.work_order WHERE (workspace,id,contact,version) =
    (NEW.workspace,NEW.order_id,NEW.contact,NEW.version-1) AND booked IS NOT NULL FOR UPDATE)
 THEN RAISE EXCEPTION 'Stale payment' USING ERRCODE='23514'; END IF;
 IF NEW.kind='credit' AND NEW.original IS NULL AND EXISTS (
  SELECT FROM public.order_money m WHERE (m.workspace,m.order_id)=(NEW.workspace,NEW.order_id)
   AND m.credits+NEW.amount>coalesce(m.charges,0)
 ) THEN RAISE EXCEPTION 'Credit exceeds active agreed work' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.check_payment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE totals public.order_money;
BEGIN
 IF NOT EXISTS(SELECT FROM public.work_order o
    JOIN public.workspace w ON w.id=o.workspace
    JOIN public.owner u ON u.workspace=w.id AND u.actor=NEW.actor
    JOIN public.receipt r ON (r.workspace,r.actor,r.command)=(o.workspace,NEW.actor,NEW.command)
    WHERE (o.workspace,o.id,o.contact)=(NEW.workspace,NEW.order_id,NEW.contact)
    AND o.booked IS NOT NULL AND o.version>=NEW.version
    AND NEW.day<=(NEW.at AT TIME ZONE w.zone)::date
    AND (r.resource,r.operation,r.version)=(o.id,'order:payment',NEW.version))
 THEN RAISE EXCEPTION 'Payment requires a booked order and command' USING ERRCODE='23514'; END IF;
 IF NEW.original IS NOT NULL AND NOT EXISTS(
   SELECT FROM public.payment p WHERE (p.workspace,p.order_id,p.id)=(NEW.workspace,NEW.order_id,NEW.original)
    AND p.original IS NULL AND p.version<NEW.version
    AND (p.kind,p.day,p.method)=(NEW.kind,NEW.day,NEW.method)
    AND abs(p.amount)>=(SELECT sum(abs(c.amount)) FROM public.payment c
       WHERE (c.workspace,c.order_id,c.original)=(p.workspace,p.order_id,p.id)))
 THEN RAISE EXCEPTION 'Invalid payment correction' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT totals FROM public.order_money WHERE (workspace,order_id)=(NEW.workspace,NEW.order_id);
 IF totals.received NOT BETWEEN 0 AND 9223372036854775807
 OR totals.returned NOT BETWEEN 0 AND totals.received
 OR totals.credits NOT BETWEEN 0 AND 9223372036854775807
 OR totals.received-totals.returned+totals.credits>9223372036854775807
 THEN RAISE EXCEPTION 'Invalid order settlement totals' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.check_piece_receipt() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS (
  SELECT FROM public.item_event e JOIN public.order_item i ON (i.workspace,i.id)=(e.workspace,e.item)
  WHERE (i.workspace,i.order_id,e.version)=(NEW.workspace,NEW.resource,NEW.version)
    AND e.day IS NOT NULL
    AND NEW.operation='order:'||CASE WHEN e.action IN ('deliver','cancel','repair') THEN e.action ELSE 'progress' END
 ) THEN RAISE EXCEPTION 'Missing piece progress fact'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER piece_progress_receipt AFTER INSERT ON receipt DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (NEW.operation IN ('order:deliver','order:cancel','order:repair','order:progress'))
 EXECUTE FUNCTION public.check_piece_receipt();
--> statement-breakpoint
CREATE OR REPLACE VIEW foundation_version AS SELECT 19 AS version;
