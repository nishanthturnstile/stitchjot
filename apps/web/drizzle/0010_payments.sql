CREATE TABLE "payment" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"contact" uuid NOT NULL,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	"version" integer NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"method" text NOT NULL,
	"day" date NOT NULL,
	"note" text NOT NULL,
	"original" uuid,
	"at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "payment_workspace_order_id_id_pk" PRIMARY KEY("workspace","order_id","id"),
	CONSTRAINT "payment_workspace_order_id_version_unique" UNIQUE("workspace","order_id","version"),
	CONSTRAINT "payment_workspace_actor_command_unique" UNIQUE("workspace","actor","command"),
	CONSTRAINT "payment_direction" CHECK (version>1 and amount<>0 and amount>=-9223372036854775807 and
 (amount<0)=((kind='refund')<>(original is not null)) and
 ((kind='credit' and method='') or (kind in ('receipt','refund') and method in ('Cash','UPI','Other')))),
	CONSTRAINT "payment_context" CHECK (day between date '0001-01-01' and date '9999-12-31' and length(note)<=500 and
 ((kind='receipt' and original is null) or note ~ '[^[:space:]]'))
);
--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_order" FOREIGN KEY ("workspace","order_id","contact") REFERENCES "public"."work_order"("workspace","id","contact") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_command" FOREIGN KEY ("workspace","actor","command") REFERENCES "public"."receipt"("workspace","actor","command") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_source" FOREIGN KEY ("workspace","order_id","original") REFERENCES "public"."payment"("workspace","order_id","id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
CREATE INDEX "payment_workspace_order_id_day_index" ON "payment" USING btree ("workspace","order_id","day");--> statement-breakpoint
CREATE INDEX "payment_workspace_order_id_original_index" ON "payment" USING btree ("workspace","order_id","original");
--> statement-breakpoint
ALTER TABLE payment ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON payment TO stitch_app
 USING (workspace=nullif(current_setting('app.workspace',true),'')::uuid
 AND actor=current_setting('app.actor',true) AND EXISTS(SELECT FROM owner WHERE workspace=payment.workspace))
 WITH CHECK (workspace=nullif(current_setting('app.workspace',true),'')::uuid
 AND actor=current_setting('app.actor',true) AND EXISTS(SELECT FROM owner WHERE workspace=payment.workspace));
GRANT SELECT,INSERT(workspace,id,order_id,contact,actor,command,version,kind,amount,method,day,note,original) ON payment TO stitch_app;

-- No item or wearer joins on the settlement side. NULL charges mean that
-- even a zero price has yet to be agreed. Preserve sums as numeric until checked.
CREATE VIEW order_money WITH (security_invoker=true) AS
 SELECT o.workspace,o.id AS order_id, a.charges,
   coalesce(a.pending,false) OR a.covered < (SELECT count(*) FROM order_item i
     WHERE (i.workspace,i.order_id)=(o.workspace,o.id)) AS incomplete,
   p.received,p.returned,p.credits,p.entries
 FROM work_order o
 CROSS JOIN LATERAL (
   SELECT sum(amount) FILTER(WHERE state='confirmed') AS charges,
    count(DISTINCT item) FILTER(WHERE state='confirmed' AND extra_for IS NULL) AS covered,
    bool_or(state='estimate') AS pending
   FROM current_share WHERE (workspace,order_id)=(o.workspace,o.id)
 ) a
 CROSS JOIN LATERAL (
   SELECT coalesce(sum(amount) FILTER(WHERE kind='receipt'),0) AS received,
    -coalesce(sum(amount) FILTER(WHERE kind='refund'),0) AS returned,
    coalesce(sum(amount) FILTER(WHERE kind='credit'),0) AS credits,
    count(*) AS entries FROM payment WHERE (workspace,order_id)=(o.workspace,o.id)
 ) p;
GRANT SELECT ON order_money TO stitch_app;
--> statement-breakpoint
CREATE FUNCTION public.payment_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 -- Rehearsal loads historical revisions against the final order version.
 -- The deferred checks below apply to every role, including restore.
 IF current_user='stitch_restore' THEN RETURN NEW; END IF;
 IF NOT EXISTS(
  SELECT FROM public.work_order WHERE (workspace,id,contact,version) =
    (NEW.workspace,NEW.order_id,NEW.contact,NEW.version-1) AND booked IS NOT NULL FOR UPDATE)
 THEN RAISE EXCEPTION 'Stale payment' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payment_revision BEFORE INSERT ON payment FOR EACH ROW EXECUTE FUNCTION payment_revision();

CREATE FUNCTION public.check_payment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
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
 OR totals.credits NOT BETWEEN 0 AND coalesce(totals.charges,0)
 OR totals.received-totals.returned+totals.credits>9223372036854775807
 THEN RAISE EXCEPTION 'Invalid order settlement totals' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_integrity AFTER INSERT ON payment DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION check_payment();
-- A receipt-only insert must never cause a false acknowledgement on retry.
CREATE FUNCTION public.check_payment_receipt() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM public.payment p WHERE
  (p.workspace,p.actor,p.command,p.order_id,p.version)=(NEW.workspace,NEW.actor,NEW.command,NEW.resource,NEW.version))
 THEN RAISE EXCEPTION 'Missing payment fact' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_receipt AFTER INSERT ON receipt DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (NEW.operation='order:payment') EXECUTE FUNCTION check_payment_receipt();
CREATE OR REPLACE VIEW foundation_version AS SELECT 10 AS version;
