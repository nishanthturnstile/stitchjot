-- Administrator-owned aggregate only. No caller-supplied relations or rows.
CREATE OR REPLACE FUNCTION public.archive_counts() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog SET row_security=off AS $$
DECLARE
  identities bigint := (SELECT count(*) FROM public."user");
  studios bigint := (SELECT count(*) FROM public.workspace);
  mappings bigint := (SELECT count(*) FROM public.owner);
BEGIN
  IF NOT EXISTS(SELECT FROM public.foundation_version WHERE version=18)
     OR identities<>mappings OR studios<>mappings
     OR EXISTS(SELECT FROM public.receipt r LEFT JOIN public.owner o
               ON o.actor=r.actor AND o.workspace=r.workspace WHERE o.actor IS NULL)
   OR EXISTS(SELECT FROM public.receipt r LEFT JOIN public.payment p
      ON (r.workspace,r.actor,r.command,r.resource,r.version)=(p.workspace,p.actor,p.command,p.order_id,p.version)
      WHERE r.operation='order:payment' AND p.id IS NULL)
   OR EXISTS(SELECT FROM public.sitting s LEFT JOIN public.receipt r
      ON (s.workspace,s.actor,s.command,s.id,s.version)=(r.workspace,r.actor,r.command,r.resource,r.version)
      WHERE r.operation IS DISTINCT FROM 'body:save' OR (s.version>1 AND NOT EXISTS (
       SELECT FROM public.sitting p
       WHERE (p.workspace,p.id,p.version,p.wearer,p.day,p.garment,p.style,p.protocol)=
             (s.workspace,s.id,s.version-1,s.wearer,s.day,s.garment,s.style,s.protocol)
       AND p.item IS NOT DISTINCT FROM s.item)))
   OR EXISTS(SELECT FROM public.sample_revision s LEFT JOIN public.receipt r
      ON (s.workspace,s.actor,s.command,s.article,s.version)=(r.workspace,r.actor,r.command,r.resource,r.version)
      JOIN public.customer_property a ON (a.workspace,a.id)=(s.workspace,s.article)
      WHERE r.operation IS DISTINCT FROM 'sample:save' OR a.kind<>'Sample garment' OR s.day<a.received
       OR (s.version>1 AND NOT EXISTS (SELECT FROM public.sample_revision p
        WHERE (p.workspace,p.article,p.version)=(s.workspace,s.article,s.version-1))))
   OR EXISTS(SELECT FROM public.receipt r WHERE r.operation='sample:cancel'
      AND (r.version<>0 OR NOT EXISTS (SELECT FROM public.customer_property a
          WHERE (a.workspace,a.id)=(r.workspace,r.resource) AND a.kind='Sample garment')))
   OR EXISTS(SELECT FROM public.receipt r WHERE r.operation='sample:save' AND NOT EXISTS (
      SELECT FROM public.sample_revision s WHERE (s.workspace,s.actor,s.command,s.article,s.version)=
      (r.workspace,r.actor,r.command,r.resource,r.version)))
   OR EXISTS(SELECT FROM public.preparation p LEFT JOIN public.receipt r
      ON (p.workspace,p.actor,p.command,p.item,p.version)=(r.workspace,r.actor,r.command,r.resource,r.version)
      WHERE r.operation IS DISTINCT FROM 'prepare:save' OR (p.version>1 AND NOT EXISTS (
        SELECT FROM public.preparation prev WHERE (prev.workspace,prev.item,prev.version)=(p.workspace,p.item,p.version-1))))
   OR EXISTS(SELECT FROM public.preparation p CROSS JOIN LATERAL jsonb_each(p.data->'selected') source
      WHERE CASE source.value->>'kind'
       WHEN 'BODY' THEN NOT EXISTS (SELECT FROM public.sitting s
         WHERE (s.workspace,s.wearer,s.id,s.version)=(p.workspace,p.wearer,(source.value->>'sitting')::uuid,(source.value->>'version')::int)
         AND s.observations @> jsonb_build_array(source.value->'fact'))
       WHEN 'SAMPLE' THEN NOT EXISTS (SELECT FROM public.sample_revision s
         WHERE (s.workspace,s.item,s.wearer,s.article,s.version)=(p.workspace,p.item,p.wearer,(source.value->>'article')::uuid,(source.value->>'version')::int)
         AND s.proposals @> jsonb_build_array(source.value->'proposal') AND s.observations @> (source.value->'facts'))
       ELSE true END)
   OR EXISTS(SELECT FROM public.receipt r WHERE r.operation='prepare:save' AND NOT EXISTS (
      SELECT FROM public.preparation p WHERE (p.workspace,p.actor,p.command,p.item,p.version)=
      (r.workspace,r.actor,r.command,r.resource,r.version)))
   OR EXISTS(SELECT FROM public.garment_cut c
      LEFT JOIN public.receipt r ON (r.workspace,r.actor,r.command,r.resource,r.version)=(c.workspace,c.actor,c.command,c.id,c.version)
      LEFT JOIN public.preparation p ON (p.workspace,p.item,p.wearer,p.version,p.basis)=(c.workspace,c.item,c.wearer,c.preparation,c.basis)
      LEFT JOIN public.item_event e ON (e.workspace,e.item,e.version)=(c.workspace,c.item,c.version)
      LEFT JOIN public.customer_property a ON (a.workspace,a.item,a.id,a.wearer)=(c.workspace,c.item,c.material,c.wearer)
      WHERE r.operation IS DISTINCT FROM 'cut:save' OR
        p.data IS DISTINCT FROM c.snapshot->'prepared' OR a.id IS NULL OR
        c.snapshot->'material'->>'id' IS DISTINCT FROM c.material::text OR
        e.action IS DISTINCT FROM CASE WHEN c.prior IS NULL THEN 'cut' ELSE 'recut' END OR
        e.reason IS DISTINCT FROM c.reason OR
        (c.prior IS NOT NULL AND NOT EXISTS(SELECT FROM public.garment_cut prior
         WHERE (prior.workspace,prior.item,prior.wearer,prior.id)=(c.workspace,c.item,c.wearer,c.prior)
          AND prior.version<c.version AND prior.preparation<c.preparation AND prior.day<=c.day)) OR
        NOT EXISTS (SELECT FROM public.order_item i WHERE (i.workspace,i.id,i.wearer)=(c.workspace,c.item,c.wearer)
           AND (i.current_cut=c.id OR EXISTS(SELECT FROM public.garment_cut n WHERE (n.workspace,n.item,n.prior)=(c.workspace,c.item,c.id)))))
   OR EXISTS(SELECT FROM public.order_item i WHERE i.current_cut IS NOT NULL AND NOT EXISTS(
      SELECT FROM public.garment_cut c WHERE (c.workspace,c.item,c.wearer,c.id)=(i.workspace,i.id,i.wearer,i.current_cut)
        AND NOT EXISTS(SELECT FROM public.garment_cut n WHERE (n.workspace,n.item,n.prior)=(c.workspace,c.item,c.id))))
   OR EXISTS(SELECT FROM public.receipt r WHERE r.operation='cut:save' AND NOT EXISTS (
      SELECT FROM public.garment_cut c WHERE (c.workspace,c.actor,c.command,c.id,c.version)=
        (r.workspace,r.actor,r.command,r.resource,r.version)))
   OR EXISTS(SELECT FROM public.receipt r WHERE r.operation='cut:review' AND
      (r.version<>0 OR NOT EXISTS(SELECT FROM public.order_item i WHERE (i.workspace,i.id)=(r.workspace,r.resource))))
   OR EXISTS(SELECT FROM public.receipt r WHERE r.operation='cut:clear' AND
      (r.version<>0 OR NOT EXISTS(SELECT FROM public.receipt prior
        WHERE (prior.workspace,prior.actor,prior.command)=(r.workspace,r.actor,r.resource)
          AND prior.operation='cut:review')))
  THEN RAISE EXCEPTION 'Inconsistent archive source or target'; END IF;
  RETURN concat_ws(',',identities,studios,mappings,
    (SELECT count(*) FROM public.receipt),(SELECT count(*) FROM public.operator_audit),
    (SELECT count(*) FROM public.person),(SELECT count(*) FROM public.photo_consent),(SELECT count(*) FROM public.work_order),(SELECT count(*) FROM public.order_item),(SELECT count(*) FROM public.item_event),(SELECT count(*) FROM public.usual_rate),(SELECT count(*) FROM public.price_quote),(SELECT count(*) FROM public.price_line),(SELECT count(*) FROM public.price_allocation),(SELECT count(*) FROM public.payment),(SELECT count(*) FROM public.customer_property),(SELECT count(*) FROM public.item_supply),(SELECT count(*) FROM public.sitting),(SELECT count(*) FROM public.sample_revision),(SELECT count(*) FROM public.preparation),(SELECT count(*) FROM public.garment_cut),(SELECT count(*) FROM public.attachment));
END $$;
REVOKE ALL ON FUNCTION public.archive_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_counts() TO stitch_backup,stitch_restore;

CREATE OR REPLACE FUNCTION public.visible_archive_counts() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT concat_ws(',', (SELECT count(*) FROM public."user"),
    (SELECT count(*) FROM public.workspace),(SELECT count(*) FROM public.owner),
    (SELECT count(*) FROM public.receipt),(SELECT count(*) FROM public.operator_audit),
    (SELECT count(*) FROM public.person),(SELECT count(*) FROM public.photo_consent),(SELECT count(*) FROM public.work_order),(SELECT count(*) FROM public.order_item),(SELECT count(*) FROM public.item_event),(SELECT count(*) FROM public.usual_rate),(SELECT count(*) FROM public.price_quote),(SELECT count(*) FROM public.price_line),(SELECT count(*) FROM public.price_allocation),(SELECT count(*) FROM public.payment),(SELECT count(*) FROM public.customer_property),(SELECT count(*) FROM public.item_supply),(SELECT count(*) FROM public.sitting),(SELECT count(*) FROM public.sample_revision),(SELECT count(*) FROM public.preparation),(SELECT count(*) FROM public.garment_cut),(SELECT count(*) FROM public.attachment))
$$;
REVOKE ALL ON FUNCTION public.visible_archive_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.visible_archive_counts() TO stitch_backup,stitch_restore;

-- Also applied by checks-only when upgrading an already provisioned v4 project.
GRANT SELECT ON person,photo_consent,work_order,order_item,item_event,usual_rate,price_quote,price_line,price_allocation,payment,customer_property,item_supply,sitting,sample_revision,preparation,garment_cut,attachment TO stitch_backup;
GRANT SELECT,INSERT ON person,photo_consent,work_order,order_item,item_event,usual_rate,price_quote,price_line,price_allocation,payment,customer_property,item_supply,sitting,sample_revision,preparation,garment_cut,attachment TO stitch_restore;
DO $$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['person','photo_consent','work_order','order_item','item_event','usual_rate','price_quote','price_line','price_allocation','payment','customer_property','item_supply','sitting','sample_revision','preparation','garment_cut','attachment'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS ops_read ON %I',rel);
  EXECUTE format('DROP POLICY IF EXISTS ops_load ON %I',rel);
  EXECUTE format('CREATE POLICY ops_read ON %I FOR SELECT TO stitch_backup,stitch_restore USING(true)',rel);
  EXECUTE format('CREATE POLICY ops_load ON %I FOR INSERT TO stitch_restore WITH CHECK(true)',rel);
 END LOOP;
END $$;

GRANT SELECT ON current_quote,current_share,order_money TO stitch_restore;
