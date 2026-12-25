DROP INDEX "order_item_workspace_order_id_index";--> statement-breakpoint
CREATE UNIQUE INDEX "one_item_per_order" ON "order_item" USING btree ("workspace","order_id");
--> statement-breakpoint
-- Check the final aggregate, not the transient shape between the header and
-- item writes. This applies to the application, migration and restore alike.
CREATE FUNCTION public.check_order_integrity(order_workspace uuid, order_key uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS (
  SELECT FROM public.work_order o
  LEFT JOIN public.order_item i ON (i.workspace,i.order_id)=(o.workspace,o.id)
  WHERE (o.workspace,o.id)=(order_workspace,order_key) AND (
   i.id IS NULL OR i.contact IS DISTINCT FROM o.contact
   OR (o.booked IS NULL AND i.hold IS NOT NULL)
   OR (o.booked IS NOT NULL AND (
    i.wearer IS NULL OR btrim(i.job)='' OR i.delivery IS NULL
    OR (i.job LIKE 'Other %' AND btrim(i.custom)='')
    OR i.delivery<o.booking
    OR (i.trial IS NOT NULL AND i.trial NOT BETWEEN o.booking AND i.delivery)
   ))
  )
 ) THEN
  RAISE EXCEPTION 'Inconsistent order' USING ERRCODE='23514', CONSTRAINT='order_integrity';
 END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.check_order_change() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='work_order' THEN
  PERFORM public.check_order_integrity(NEW.workspace,NEW.id);
 ELSE
  IF TG_OP<>'DELETE' THEN
   PERFORM public.check_order_integrity(NEW.workspace,NEW.order_id);
  END IF;
  IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND (OLD.workspace,OLD.order_id) IS DISTINCT FROM (NEW.workspace,NEW.order_id)) THEN
   PERFORM public.check_order_integrity(OLD.workspace,OLD.order_id);
  END IF;
 END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER check_order_header AFTER INSERT OR UPDATE ON public.work_order
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_order_change();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER check_order_item AFTER INSERT OR UPDATE OR DELETE ON public.order_item
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_order_change();
--> statement-breakpoint
SELECT public.check_order_integrity(workspace,id) FROM public.work_order;
--> statement-breakpoint
CREATE OR REPLACE VIEW foundation_version AS SELECT 7 AS version;
