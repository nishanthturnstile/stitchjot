CREATE FUNCTION public.first_work_day(target_workspace uuid, target_order uuid) RETURNS date
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT min(fact.day) FROM public.order_item i
 JOIN LATERAL (
   SELECT e.day FROM public.item_event e WHERE (e.workspace,e.item)=(i.workspace,i.id)
     AND e.day IS NOT NULL AND e.action<>'repair'
   UNION ALL
   SELECT c.day FROM public.garment_cut c WHERE (c.workspace,c.item)=(i.workspace,i.id)
 ) fact ON true WHERE (i.workspace,i.order_id)=(target_workspace,target_order)
$$;
CREATE FUNCTION public.guard_booking_day() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.booking>public.first_work_day(OLD.workspace,OLD.id)
 THEN RAISE EXCEPTION 'Booking date follows recorded work' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_booking_day BEFORE UPDATE OF booking ON work_order
 FOR EACH ROW WHEN (OLD.booking IS DISTINCT FROM NEW.booking AND OLD.booked IS NOT NULL)
 EXECUTE FUNCTION public.guard_booking_day();
--> statement-breakpoint
CREATE FUNCTION public.piece_event_stage(action text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT CASE action
  WHEN 'stitch' THEN 'Stitching' WHEN 'restitch' THEN 'Stitching'
  WHEN 'trial' THEN 'Trial' WHEN 'retry-trial' THEN 'Trial'
  WHEN 'ready' THEN 'Ready' WHEN 'deliver' THEN 'Delivered' WHEN 'cancel' THEN 'Cancelled'
 END
$$;
-- Replay the immutable predecessor even when the final stage is already loaded on restore.
CREATE FUNCTION public.piece_event_matches_history(event public.item_event) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(
  SELECT FROM public.order_item i JOIN public.work_order w ON (w.workspace,w.id)=(i.workspace,i.order_id)
  JOIN public.workspace studio ON studio.id=i.workspace
  LEFT JOIN LATERAL (
    SELECT e.day,public.piece_event_stage(e.action) AS stage
    FROM public.item_event e WHERE (e.workspace,e.item)=(i.workspace,i.id)
      AND e.version<event.version AND e.day IS NOT NULL AND e.action<>'repair'
    ORDER BY e.version DESC LIMIT 1
  ) prior ON true
  LEFT JOIN LATERAL (
    SELECT e.action FROM public.item_event e WHERE (e.workspace,e.item)=(i.workspace,i.id)
      AND e.version<event.version AND e.action IN ('hold','resume')
    ORDER BY e.version DESC LIMIT 1
  ) pause ON true
  WHERE (i.workspace,i.id)=(event.workspace,event.item)
   AND event.day<=(event.at AT TIME ZONE studio.zone)::date
   AND (prior.day IS NULL OR event.day>=prior.day)
   AND (event.action='cancel' OR pause.action IS DISTINCT FROM 'hold')
   AND (event.action='repair' OR w.booked IS NOT NULL)
   AND (event.action='repair' OR EXISTS(SELECT FROM public.item_event later
     WHERE (later.workspace,later.item)=(i.workspace,i.id)
       AND later.version>event.version AND later.day IS NOT NULL AND later.action<>'repair')
     OR i.progress=public.piece_event_stage(event.action))
   AND CASE event.action
    WHEN 'repair' THEN event.version=1 AND i.repair_of IS NOT NULL
    WHEN 'stitch' THEN prior.stage='Trial' OR (prior.stage IS NULL AND (
      i.job IN ('Alteration','Saree fall','Dupatta finishing','Other service') OR
      EXISTS(SELECT FROM public.garment_cut c WHERE (c.workspace,c.item)=(i.workspace,i.id)
        AND c.version<event.version AND c.day<=event.day)))
    WHEN 'trial' THEN prior.stage IN ('Stitching','Trial')
    WHEN 'ready' THEN prior.stage='Stitching'
    WHEN 'restitch' THEN prior.stage='Ready'
    WHEN 'retry-trial' THEN prior.stage='Ready'
    WHEN 'deliver' THEN prior.stage='Ready'
    WHEN 'cancel' THEN prior.stage IS NULL OR prior.stage NOT IN ('Delivered','Cancelled')
    ELSE false END
 )
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.guard_piece_progress() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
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
 SELECT e.action INTO step FROM public.work_order w
 JOIN public.item_event e ON (e.workspace,e.item,e.version)=(NEW.workspace,NEW.id,w.version+1)
 WHERE (w.workspace,w.id)=(NEW.workspace,NEW.order_id) AND e.day IS NOT NULL;
 IF (step IS NOT NULL OR NEW.progress IS DISTINCT FROM OLD.progress)
  AND (step IS NULL OR NEW.progress IS DISTINCT FROM public.piece_event_stage(step)
   OR (step<>'cancel' AND OLD.hold IS NOT NULL))
 THEN RAISE EXCEPTION 'Invalid piece stage transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.check_piece_event() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS (
  SELECT FROM public.order_item i JOIN public.work_order w ON (w.workspace,w.id)=(i.workspace,i.order_id)
  JOIN public.workspace studio ON studio.id=i.workspace
  JOIN public.receipt r ON (r.workspace,r.resource,r.version)=(w.workspace,w.id,NEW.version)
  WHERE (i.workspace,i.id)=(NEW.workspace,NEW.item) AND w.version>=NEW.version
    AND r.operation='order:'||CASE WHEN NEW.action IN ('deliver','cancel','repair') THEN NEW.action ELSE 'progress' END
    AND (current_user<>'stitch_app' OR (NEW.day=(NEW.at AT TIME ZONE studio.zone)::date
      AND (NEW.action='repair' OR NEW.day>=w.booking)))
 ) OR NOT public.piece_event_matches_history(NEW)
 THEN RAISE EXCEPTION 'Invalid piece history or missing saved order action' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.check_price_members() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT FROM public.current_share a JOIN public.order_item i
 ON (i.workspace,i.order_id,i.id)=(a.workspace,a.order_id,a.item)
 WHERE (a.workspace,a.order_id)=(NEW.workspace,NEW.order_id) AND (
  (i.wearer,i.quantity) IS DISTINCT FROM (a.wearer,a.quantity)
  OR (a.set_no IS NOT NULL AND (i.set_no IS DISTINCT FROM a.set_no OR EXISTS(
   SELECT FROM public.order_item m WHERE (m.workspace,m.order_id,m.set_no)=(a.workspace,a.order_id,a.set_no)
   AND m.progress IS DISTINCT FROM 'Cancelled'
   AND NOT EXISTS (SELECT FROM public.current_share s WHERE
    (s.workspace,s.order_id,s.quote,s.item)=(m.workspace,m.order_id,a.quote,m.id))
  ))))
 ) THEN RAISE EXCEPTION 'Pricing membership changed' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE FUNCTION public.guard_quote_piece() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT FROM public.order_item i
   WHERE (i.workspace,i.order_id,i.id)=(NEW.workspace,NEW.order_id,NEW.item) AND i.progress='Cancelled')
 THEN RAISE EXCEPTION 'Cannot add a charge to cancelled work' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_quote_piece BEFORE INSERT ON price_allocation
 FOR EACH ROW WHEN (current_user='stitch_app') EXECUTE FUNCTION public.guard_quote_piece();
--> statement-breakpoint
CREATE FUNCTION public.piece_integrity_ready() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS (
   SELECT FROM (VALUES
    ('public.work_order'::regclass,'guard_booking_day'),('public.order_item'::regclass,'guard_piece_progress'),
    ('public.item_event'::regclass,'piece_event_integrity'),('public.receipt'::regclass,'piece_progress_receipt'),
    ('public.price_allocation'::regclass,'guard_quote_piece'),('public.price_quote'::regclass,'priced_members')
   ) expected(rel, name)
   WHERE NOT EXISTS (SELECT FROM pg_trigger t WHERE t.tgrelid=expected.rel AND t.tgname=expected.name
     AND t.tgenabled IN ('O','A'))
 ) AND NOT EXISTS (
   SELECT FROM (VALUES ('public.item_cancel_once'),('public.item_deliver_once')) expected(name)
   WHERE NOT EXISTS (SELECT FROM pg_index i WHERE i.indexrelid=to_regclass(expected.name)
      AND i.indrelid='public.item_event'::regclass AND i.indisunique AND i.indisvalid AND i.indisready)
 ) AND NOT EXISTS (
   SELECT FROM (VALUES
    ('public.item_event'::regclass,'event_lifecycle'),('public.order_item'::regclass,'item_progress'),
    ('public.order_item'::regclass,'item_repair_source')
   ) expected(rel, name)
   WHERE NOT EXISTS (SELECT FROM pg_constraint c WHERE c.conrelid=expected.rel AND c.conname=expected.name AND c.convalidated)
 )
$$;
CREATE OR REPLACE VIEW foundation_version AS SELECT 20 AS version;
