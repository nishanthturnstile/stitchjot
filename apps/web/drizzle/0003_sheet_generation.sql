ALTER TABLE "recovery_code" ADD COLUMN "generation" uuid DEFAULT gen_random_uuid() NOT NULL;
--> statement-breakpoint
-- Existing sheets remain usable. Only new disclosures share an opaque
-- generation across all eight verifiers. The marker cannot reset a password.
CREATE INDEX recovery_generation ON recovery_code(generation) WHERE used IS NULL AND revoked IS NULL;
-- The signed-out owner also needs to revalidate a newly issued sheet.
-- Return only a boolean for the random marker, never an actor or verifier.
CREATE FUNCTION public.current_sheet(marker uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT count(*)=8 FROM public.recovery_code c
    JOIN public.owner o ON o.actor=c.actor AND o.workspace=c.workspace AND o.active
    WHERE c.generation=marker AND c.revoked IS NULL AND c.used IS NULL AND c.expires>statement_timestamp()
$$;
REVOKE ALL ON FUNCTION public.current_sheet(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_sheet(uuid) TO stitch_app;
CREATE OR REPLACE VIEW foundation_version AS SELECT 4 AS version;
