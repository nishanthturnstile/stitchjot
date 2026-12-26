-- Guard the mutable T007 rows that give sealed prices their identity.
-- The backup layout stays at 9. No work or price history is rewritten.
CREATE FUNCTION public.guard_priced_order() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='work_order' THEN
  -- pricing_revision() uses version + 1 to decide which lines can be inserted.
  -- A rewind, even for one statement, would reopen a sealed agreement.
  IF NEW.version < OLD.version OR (OLD.booked IS NOT NULL AND NEW.booked IS DISTINCT FROM OLD.booked)
  THEN RAISE EXCEPTION 'Cannot rewind an order' USING ERRCODE='23514'; END IF;
 ELSIF EXISTS (SELECT FROM public.current_share WHERE (workspace,order_id,item)=(OLD.workspace,OLD.order_id,OLD.id)) THEN
  RAISE EXCEPTION 'Cannot change priced work' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_priced_revision BEFORE UPDATE OF version,booked ON work_order
 FOR EACH ROW EXECUTE FUNCTION guard_priced_order();
CREATE TRIGGER guard_priced_identity BEFORE UPDATE OF job,custom ON order_item
 FOR EACH ROW WHEN ((NEW.job,NEW.custom) IS DISTINCT FROM (OLD.job,OLD.custom))
 EXECUTE FUNCTION guard_priced_order();
--> statement-breakpoint
-- Check both complete estimates and confirmed agreements against their lines.
-- Incomplete estimates may still have missing amounts, reasons and shares.
CREATE OR REPLACE FUNCTION public.check_price_quote() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
 subtotal numeric; complete boolean; roots bigint; allocated numeric; order_row public.work_order;
 missing_amount boolean; missing_share boolean; supplied_only boolean; invalid_line boolean;
BEGIN
 SELECT * INTO STRICT order_row FROM public.work_order WHERE (workspace,id)=(NEW.workspace,NEW.order_id);
 IF NEW.version>order_row.version OR (NEW.state='confirmed' AND order_row.booked IS NULL)
 OR (NEW.replaces IS NOT NULL AND NOT EXISTS(SELECT FROM public.price_quote q
  WHERE (q.workspace,q.order_id,q.id)=(NEW.workspace,NEW.order_id,NEW.replaces) AND q.state='estimate' AND q.version<NEW.version
  AND (NEW.state='discarded' OR (
    (q.extra_for,q.set_no) IS NOT DISTINCT FROM (NEW.extra_for,NEW.set_no)
    AND (SELECT array_agg(item ORDER BY item) FROM public.price_allocation WHERE
      (workspace,order_id,quote)=(NEW.workspace,NEW.order_id,q.id) AND parent IS NULL)
    = (SELECT array_agg(item ORDER BY item) FROM public.price_allocation WHERE
      (workspace,order_id,quote)=(NEW.workspace,NEW.order_id,NEW.id) AND parent IS NULL)
  ))))
 THEN RAISE EXCEPTION 'Invalid quote transition' USING ERRCODE='23514'; END IF;
 IF NEW.state='discarded' THEN RETURN NULL; END IF;
 SELECT sum(amount),bool_or(amount IS NULL),bool_and(supplier='Customer'),
  bool_or(position>60 OR (supplier<>'' AND category IN ('Stitching','Customisation and alteration'))
    OR div(thousandths::numeric*rate+500,1000)>9223372036854775807),
  bool_and(amount IS NOT NULL AND thousandths IS NOT NULL AND unit ~ '[^[:space:]]'
    AND (supplier='Customer' OR rate IS NOT NULL OR override IS NOT NULL)
    AND (NEW.extra_for IS NULL OR description ~ '[^[:space:]]')
    AND (category NOT IN ('Fabric','Lining','Padding','Accessories and decoration') OR supplier<>''))
 INTO subtotal,missing_amount,supplied_only,invalid_line,complete FROM public.price_line
 WHERE (workspace,order_id,quote)=(NEW.workspace,NEW.order_id,NEW.id);
 SELECT count(*),sum(amount),bool_or(amount IS NULL) INTO roots,allocated,missing_share FROM public.price_allocation
 WHERE (workspace,order_id,quote)=(NEW.workspace,NEW.order_id,NEW.id) AND parent IS NULL;
 IF roots=0 OR (NEW.set_no IS NULL)<>(roots=1) OR invalid_line
 OR subtotal>9223372036854775807 OR allocated>9223372036854775807
 OR (NOT missing_amount AND subtotal<coalesce(NEW.discount,0))
 OR (NEW.total IS NOT NULL AND (
   complete IS NOT TRUE OR missing_share
   OR (NEW.final IS NOT NULL)<>(NEW.reason ~ '[^[:space:]]')
   OR NEW.total IS DISTINCT FROM coalesce(NEW.final,subtotal-coalesce(NEW.discount,0))
   OR allocated IS DISTINCT FROM NEW.total
   -- A formerly accepted, reasoned override must still restore unchanged.
   OR (current_user='stitch_app' AND supplied_only AND NEW.total>0)
 ))
 THEN RAISE EXCEPTION 'Invalid quote breakdown' USING ERRCODE='23514'; END IF;
 IF NEW.state='confirmed' AND (SELECT sum(total) FROM public.price_quote
    WHERE (workspace,order_id)=(NEW.workspace,NEW.order_id) AND state='confirmed')>9223372036854775807
 THEN RAISE EXCEPTION 'Agreed order total too large' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
