ALTER TABLE "person" DROP CONSTRAINT "contact_phone";--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "erased" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "contact_phone" CHECK ("person"."digits"=regexp_replace("person"."phone",'[^0-9]','','g') and (case when "person"."root" and not "person"."erased" then length("person"."digits") between 6 and 15 else "person"."phone"='' and "person"."address"='' and "person"."email"='' and "person"."whatsapp"='' end));
--> statement-breakpoint
CREATE POLICY provision ON public.receipt TO stitch_migrate USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE FUNCTION public.person_erasure_objects(studio uuid, target uuid) RETURNS TABLE(object uuid)
 LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT a.object FROM public.attachment a
 LEFT JOIN public.order_item i ON (i.workspace,i.id)=(a.workspace,a.item)
 WHERE a.workspace=studio AND (a.subject=target OR i.wearer=target)
 ORDER BY a.object
$$;
REVOKE ALL ON FUNCTION public.person_erasure_objects(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.person_erasure_objects(uuid,uuid) TO stitch_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.guard_priced_order() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='work_order' THEN
  IF NEW.version<OLD.version OR (OLD.booked IS NOT NULL AND NEW.booked IS DISTINCT FROM OLD.booked) THEN
   RAISE EXCEPTION 'Cannot rewind an order' USING ERRCODE='23514';
  END IF;
 ELSIF NOT (current_user='stitch_migrate' AND OLD.job=NEW.job) AND
   EXISTS(SELECT FROM public.current_share WHERE (workspace,order_id,item)=(OLD.workspace,OLD.order_id,OLD.id)) THEN
  RAISE EXCEPTION 'Cannot change priced work' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.guard_returned_article() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.returned IS NOT NULL AND NOT (
   current_user='stitch_migrate'
   AND (to_jsonb(NEW)-ARRAY['tag','condition','assessment','outcome'])
       =(to_jsonb(OLD)-ARRAY['tag','condition','assessment','outcome'])
 ) THEN RAISE EXCEPTION 'Article already returned' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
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
 IF current_user='stitch_migrate' AND TG_OP='UPDATE'
    AND (to_jsonb(NEW)-ARRAY['custom','occasion','design','fit','cloth','instructions','notes','hold','sample_basis_version'])
          =(to_jsonb(OLD)-ARRAY['custom','occasion','design','fit','cloth','instructions','notes','hold','sample_basis_version'])
 THEN RETURN NEW; END IF;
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
--> statement-breakpoint
CREATE FUNCTION public.erase_known_text(value text, tokens text[]) RETURNS text
 LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
DECLARE token text;
BEGIN
 FOREACH token IN ARRAY tokens LOOP
  IF length(token)>=3 OR lower(value)=lower(token) AND token<>'' THEN
   value := regexp_replace(value,'(?iq)'||token,repeat('*',length(token)),'g');
  END IF;
 END LOOP;
 RETURN value;
END $$;
REVOKE ALL ON FUNCTION public.erase_known_text(text,text[]) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.erase_known_fields(data jsonb, fields text[], tokens text[]) RETURNS jsonb
 LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_object_agg(key,case when key=ANY(fields) and jsonb_typeof(value)='string'
   then to_jsonb(public.erase_known_text(value#>>'{}',tokens)) else value end),'{}')
 FROM jsonb_each(data)
$$;
REVOKE ALL ON FUNCTION public.erase_known_fields(jsonb,text[],text[]) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.redact_person(studio uuid, erased_person uuid) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
 p public.person;
 worn uuid[];
 orders uuid[];
 photos uuid[];
 keys uuid[];
 samples uuid[];
 affected_preparations uuid[];
 readings uuid[];
 tokens text[];
 marker text := 'Erased personal details';
BEGIN
 SELECT * INTO p FROM public.person WHERE (workspace,id)=(studio,erased_person);
 IF NOT FOUND OR p.erased THEN RETURN; END IF;
 tokens := ARRAY[p.name,p.phone,p.digits,p.email,p.address,p.whatsapp];
 SELECT coalesce(array_agg(id),'{}') INTO worn FROM public.order_item WHERE workspace=studio AND wearer=erased_person;
 SELECT coalesce(array_agg(o.id),'{}') INTO orders FROM public.work_order o WHERE o.workspace=studio AND
  (o.contact=erased_person OR EXISTS(SELECT FROM public.order_item i WHERE (i.workspace,i.order_id)=(o.workspace,o.id) AND i.id=ANY(worn)));
 SELECT coalesce(array_agg(id),'{}'),coalesce(array_agg(object),'{}') INTO photos,keys
 FROM public.attachment WHERE workspace=studio AND (subject=erased_person OR item=ANY(worn));
 SELECT coalesce(array_agg(a.id),'{}') INTO samples FROM public.customer_property a
 WHERE a.workspace=studio AND a.kind='Sample garment' AND (a.owner=erased_person OR a.item=ANY(worn)
   OR EXISTS(SELECT FROM public.sample_revision s WHERE (s.workspace,s.article,s.wearer)=(a.workspace,a.id,erased_person)));
 SELECT coalesce(array_agg(DISTINCT item),'{}') INTO affected_preparations FROM public.sample_revision
 WHERE workspace=studio AND article=ANY(samples);
 SELECT coalesce(array_agg(DISTINCT id),'{}') INTO readings FROM public.sitting WHERE workspace=studio AND wearer=erased_person;

 DELETE FROM public.attachment WHERE workspace=studio AND id=ANY(photos);
 DELETE FROM public.photo_consent WHERE workspace=studio AND (subject=erased_person OR id=ANY(photos));
 DELETE FROM public.upload_attempt WHERE workspace=studio AND id=ANY(keys) AND state='committed';
 DELETE FROM public.sitting WHERE workspace=studio AND wearer=erased_person;
 UPDATE public.receipt r SET fingerprint='-',operation='privacy:redacted',resource=null
 WHERE r.workspace=studio AND ((r.operation IN ('sample:save','sample:cancel') AND r.resource=ANY(samples))
   OR (r.operation='body:save' AND r.resource=ANY(readings)));
 DELETE FROM public.sample_revision WHERE workspace=studio AND article=ANY(samples);
 DELETE FROM public.repeat_work WHERE workspace=studio AND wearer=erased_person;
 DELETE FROM public.fitting WHERE workspace=studio AND wearer=erased_person;

 -- Retain seal/receipt relationships and chronology, without the erased
 -- measurement inputs or cut snapshot. A later cut must use a fresh basis.
 UPDATE public.preparation SET data='{"selected":{},"adjustments":[],"state":"Incomplete"}'
 WHERE workspace=studio AND wearer=erased_person;
 UPDATE public.preparation d SET data =
  jsonb_set(jsonb_set(d.data,'{selected}',coalesce((
   SELECT jsonb_object_agg(key,value) FROM jsonb_each(d.data->'selected')
   WHERE NOT (value->>'kind'='SAMPLE' AND (value->>'article')::uuid=ANY(samples))
  ),'{}')), '{state}', '"Incomplete"')
 WHERE d.workspace=studio AND d.item=ANY(affected_preparations) AND d.wearer<>erased_person;
 UPDATE public.garment_cut g SET reason=case when g.prior is not null then marker end,
   snapshot=jsonb_build_object('method','Hand-drafted','prepared',d.data,'material',jsonb_build_object('id',g.material))
 FROM public.preparation d
 WHERE (d.workspace,d.item,d.version)=(g.workspace,g.item,g.preparation)
   AND g.workspace=studio AND g.wearer=erased_person;
 UPDATE public.garment_cut g SET snapshot=jsonb_set(
   case when a.owner=erased_person then
     jsonb_set(jsonb_set(g.snapshot,'{ownerName}','"Erased contact"'),
       '{material}',(g.snapshot->'material')||jsonb_build_object('tag','Retained article','condition',marker,'assessment',null))
   else g.snapshot end,'{prepared}',d.data)
 FROM public.preparation d, public.customer_property a
 WHERE (d.workspace,d.item,d.version)=(g.workspace,g.item,g.preparation)
   AND (a.workspace,a.id)=(g.workspace,g.material) AND g.workspace=studio AND g.wearer<>erased_person
   AND (a.owner=erased_person OR g.item=ANY(affected_preparations));
 UPDATE public.item_event SET reason=marker WHERE workspace=studio AND item=ANY(worn) AND reason IS NOT NULL;
 UPDATE public.item_event e SET reason=public.erase_known_text(e.reason,tokens) FROM public.order_item i
 WHERE (e.workspace,e.item)=(i.workspace,i.id) AND i.workspace=studio AND i.order_id=ANY(orders)
   AND i.wearer IS DISTINCT FROM erased_person AND e.reason IS NOT NULL;
 UPDATE public.garment_cut g SET reason=public.erase_known_text(g.reason,tokens),
   snapshot=public.erase_known_fields(g.snapshot,ARRAY['ownerName','work','design','fit','instructions','marks'],tokens)
 FROM public.order_item i WHERE (g.workspace,g.item)=(i.workspace,i.id)
   AND i.workspace=studio AND i.order_id=ANY(orders) AND g.wearer<>erased_person;
 UPDATE public.fitting f SET facts=public.erase_known_fields(f.facts,ARRAY['area','scope','issue','action','outcome'],tokens)
 WHERE f.workspace=studio AND f.order_id=ANY(orders) AND f.wearer<>erased_person;
 UPDATE public.customer_property a SET tag='Retained article '||a.id::text,condition=marker,
   assessment=null,outcome=case when a.returned IS NOT NULL then marker end
 WHERE a.workspace=studio AND (a.owner=erased_person OR a.item=ANY(worn));
 DELETE FROM public.item_supply WHERE workspace=studio AND item=ANY(worn);
 UPDATE public.order_item SET custom=case when custom<>'' then 'Erased work' else custom end,
   occasion='',design='',fit='',cloth='',instructions='',notes='',
   hold=case when hold IS NOT NULL then marker end WHERE workspace=studio AND id=ANY(worn);
 UPDATE public.order_item SET
   custom=public.erase_known_text(custom,tokens),
   occasion=public.erase_known_text(occasion,tokens),design=public.erase_known_text(design,tokens),
   fit=public.erase_known_text(fit,tokens),cloth=public.erase_known_text(cloth,tokens),
   instructions=public.erase_known_text(instructions,tokens),notes=public.erase_known_text(notes,tokens),
   hold=public.erase_known_text(hold,tokens)
 WHERE workspace=studio AND order_id=ANY(orders) AND wearer IS DISTINCT FROM erased_person;
 UPDATE public.payment SET note=case when contact=erased_person and note<>'' then marker else public.erase_known_text(note,tokens) end
 WHERE workspace=studio AND order_id=ANY(orders);
 UPDATE public.price_quote SET reason=public.erase_known_text(reason,tokens) WHERE workspace=studio AND order_id=ANY(orders);
 UPDATE public.price_line SET description=public.erase_known_text(description,tokens) WHERE workspace=studio AND order_id=ANY(orders);

 UPDATE public.receipt r SET fingerprint='-',operation='privacy:redacted',resource=null WHERE r.workspace=studio AND (
   (r.operation='order:fitting' AND r.resource=ANY(orders) AND NOT EXISTS(
     SELECT FROM public.fitting f WHERE (f.workspace,f.actor,f.command)=(r.workspace,r.actor,r.command)))
   OR (r.operation='order:repeat' AND r.resource=ANY(orders) AND NOT EXISTS(
     SELECT FROM public.repeat_work w WHERE (w.workspace,w.actor,w.command)=(r.workspace,r.actor,r.command)))
   OR (r.operation='client:photo' AND r.resource=ANY(photos))
   OR (r.operation IN ('client:save','client:archive','body:save') AND r.resource=erased_person)
 );
 UPDATE public.work_order SET version=version+1,saved=now() WHERE workspace=studio AND id=ANY(orders);
 UPDATE public.person SET erased=true,name=case when root then 'Erased contact' else 'Erased wearer' end,
   phone='',digits='',email='',address='',whatsapp='',preferences='',instructions='',minor=false,archived=null,
   version=version+1,saved=now()
 WHERE (workspace,id)=(studio,erased_person);
END $$;
REVOKE ALL ON FUNCTION public.redact_person(uuid,uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.apply_person_erasure(target uuid, intent uuid, expected integer, match text) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 scoped_workspace uuid := nullif(current_setting('app.workspace',true),'')::uuid;
 owner_actor text := current_setting('app.actor',true);
BEGIN
 IF NOT EXISTS(SELECT FROM public.owner WHERE workspace=scoped_workspace AND actor=owner_actor AND active)
 THEN RETURN false; END IF;
 PERFORM 1 FROM public.workspace WHERE id=scoped_workspace FOR UPDATE;
 IF NOT EXISTS(SELECT FROM public.person WHERE (workspace,id,version,erased)=(scoped_workspace,target,expected,false))
   OR EXISTS(SELECT FROM public.receipt WHERE (workspace,actor,command)=(scoped_workspace,owner_actor,intent))
 THEN RETURN false; END IF;
 PERFORM public.redact_person(scoped_workspace,target);
 INSERT INTO public.receipt(workspace,actor,command,operation,version,resource,fingerprint)
 VALUES(scoped_workspace,owner_actor,intent,'privacy:pending',expected+1,target,match);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.apply_person_erasure(uuid,uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_person_erasure(uuid,uuid,integer,text) TO stitch_app;
--> statement-breakpoint
CREATE FUNCTION public.complete_person_erasure(intent uuid) RETURNS boolean
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH finished AS (
   UPDATE public.receipt r SET operation='privacy:erased'
   WHERE r.workspace=nullif(current_setting('app.workspace',true),'')::uuid AND r.actor=current_setting('app.actor',true)
     AND r.command=intent AND r.operation='privacy:pending'
     AND EXISTS (SELECT FROM public.owner o WHERE (o.workspace,o.actor)=(r.workspace,r.actor) AND o.active)
   RETURNING 1
 ) SELECT EXISTS(SELECT FROM finished)
$$;
REVOKE ALL ON FUNCTION public.complete_person_erasure(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_person_erasure(uuid) TO stitch_app;
--> statement-breakpoint
DO $$
DECLARE relation text;
BEGIN
 FOREACH relation IN ARRAY ARRAY['sitting','sample_revision','preparation','garment_cut','fitting','repeat_work'] LOOP
  EXECUTE format(
   'CREATE POLICY private_wearer ON public.%I AS RESTRICTIVE TO stitch_app
    USING (NOT EXISTS (SELECT FROM public.person p WHERE (p.workspace,p.id)=(%I.workspace,%I.wearer) AND p.erased))
    WITH CHECK (NOT EXISTS (SELECT FROM public.person p WHERE (p.workspace,p.id)=(%I.workspace,%I.wearer) AND p.erased))',
   relation,relation,relation,relation,relation);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.replay_person_erasure(studio uuid, target uuid) RETURNS uuid[]
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE objects uuid[];
BEGIN
 IF session_user<>'stitch_restore' OR EXISTS(SELECT FROM pg_roles WHERE rolname='stitch_app' AND rolcanlogin) THEN
   RAISE EXCEPTION 'Keep the restore target closed';
 END IF;
 SELECT coalesce(array_agg(o.object),'{}') INTO objects FROM public.person_erasure_objects(studio,target) o;
 PERFORM public.redact_person(studio,target);
 RETURN objects;
END $$;
REVOKE ALL ON FUNCTION public.replay_person_erasure(uuid,uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE OR REPLACE VIEW foundation_version AS SELECT 23 AS version;
