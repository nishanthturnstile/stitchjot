-- A draft can change wearer. A revision keeps the original item's linkage,
-- even when that piece no longer belongs to the original wearer.
CREATE FUNCTION public.has_previous_sitting(
  studio uuid, sitting_id uuid, prior_version integer, subject uuid,
  piece uuid, sitting_day date, intended_garment text, sitting_style text, dictionary text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT studio=nullif(current_setting('app.workspace',true),'')::uuid
    AND EXISTS (
      SELECT FROM public.owner o
      WHERE o.workspace=studio AND o.active AND o.actor=current_setting('app.actor',true)
    )
    AND EXISTS (
      SELECT FROM public.sitting s
      WHERE (s.workspace,s.id,s.version,s.wearer,s.day,s.garment,s.style,s.protocol)=
            (studio,sitting_id,prior_version,subject,sitting_day,intended_garment,sitting_style,dictionary)
        AND s.item IS NOT DISTINCT FROM piece
    )
$$;
REVOKE ALL ON FUNCTION public.has_previous_sitting(uuid,uuid,integer,uuid,uuid,date,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_previous_sitting(uuid,uuid,integer,uuid,uuid,date,text,text,text) TO stitch_app;
--> statement-breakpoint
ALTER POLICY scoped ON public.sitting WITH CHECK (
  workspace=nullif(current_setting('app.workspace',true),'')::uuid
  AND actor=current_setting('app.actor',true)
  AND EXISTS (SELECT FROM public.owner o WHERE o.workspace=sitting.workspace AND o.active AND o.actor=sitting.actor)
  AND CASE WHEN version=1 THEN (
    item IS NULL OR EXISTS (
      SELECT FROM public.order_item i WHERE (i.workspace,i.id,i.wearer)=(sitting.workspace,sitting.item,sitting.wearer)
    )
  ) ELSE public.has_previous_sitting(workspace,id,version-1,wearer,item,day,garment,style,protocol) END
);
CREATE OR REPLACE VIEW foundation_version AS SELECT 13 AS version;
