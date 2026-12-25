-- Administrator-owned aggregate only. No caller-supplied relations or rows.
CREATE OR REPLACE FUNCTION public.archive_counts() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog SET row_security=off AS $$
DECLARE
  identities bigint := (SELECT count(*) FROM public."user");
  studios bigint := (SELECT count(*) FROM public.workspace);
  mappings bigint := (SELECT count(*) FROM public.owner);
BEGIN
  IF NOT EXISTS(SELECT FROM public.foundation_version WHERE version=4)
     OR identities<>mappings OR studios<>mappings
     OR EXISTS(SELECT FROM public.receipt r LEFT JOIN public.owner o
               ON o.actor=r.actor AND o.workspace=r.workspace WHERE o.actor IS NULL)
  THEN RAISE EXCEPTION 'Inconsistent archive source or target'; END IF;
  RETURN concat_ws(',',identities,studios,mappings,
    (SELECT count(*) FROM public.receipt),(SELECT count(*) FROM public.operator_audit));
END $$;
REVOKE ALL ON FUNCTION public.archive_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_counts() TO stitch_backup,stitch_restore;

CREATE OR REPLACE FUNCTION public.visible_archive_counts() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT concat_ws(',', (SELECT count(*) FROM public."user"),
    (SELECT count(*) FROM public.workspace),(SELECT count(*) FROM public.owner),
    (SELECT count(*) FROM public.receipt),(SELECT count(*) FROM public.operator_audit))
$$;
REVOKE ALL ON FUNCTION public.visible_archive_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.visible_archive_counts() TO stitch_backup,stitch_restore;
