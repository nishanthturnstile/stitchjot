ALTER TABLE "item_event" DROP CONSTRAINT "item_action";--> statement-breakpoint
DROP INDEX "one_item_per_order";--> statement-breakpoint
ALTER TABLE "item_event" ADD COLUMN "quantity" integer;--> statement-breakpoint
ALTER TABLE "order_item" ADD COLUMN "position" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "order_item" ADD COLUMN "quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "order_item" ADD COLUMN "set_no" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "item_position" ON "order_item" USING btree ("workspace","order_id","position");--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_action" CHECK ("item_event"."version">0 and "item_event"."action" in ('draft','book','update','hold','resume','split','add') and ("item_event"."action"='hold')=("item_event"."reason" is not null));--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "event_quantity" CHECK (case when "item_event"."quantity" is null then "item_event"."action" not in ('split','add') else "item_event"."quantity">0 end);--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "item_count" CHECK ("order_item"."position">0 and "order_item"."quantity">0 and ("order_item"."set_no" is null or ("order_item"."set_no">0 and "order_item"."quantity"=1)));
--> statement-breakpoint
-- Position 1 is safe for every prior order because 0006 enforced a single item.
-- Keep both deferred triggers and validate the final header and every member.
CREATE OR REPLACE FUNCTION public.check_order_integrity(order_workspace uuid, order_key uuid)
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
 ) OR EXISTS (
  SELECT FROM public.order_item i
  JOIN public.work_order o ON (o.workspace,o.id)=(i.workspace,i.order_id)
  WHERE (i.workspace,i.order_id)=(order_workspace,order_key)
    AND o.booked IS NOT NULL AND i.set_no IS NOT NULL
  GROUP BY i.set_no HAVING count(*) < 2
 ) THEN
  RAISE EXCEPTION 'Inconsistent order' USING ERRCODE='23514', CONSTRAINT='order_integrity';
 END IF;
END $$;
--> statement-breakpoint
GRANT UPDATE(quantity,set_no) ON order_item TO stitch_app;
--> statement-breakpoint
SELECT public.check_order_integrity(workspace,id) FROM public.work_order;
--> statement-breakpoint
CREATE OR REPLACE VIEW foundation_version AS SELECT 8 AS version;
