CREATE TABLE "privacy_restore" (
	"id" boolean PRIMARY KEY NOT NULL,
	"pending" boolean NOT NULL,
	"archive" text
);
--> statement-breakpoint
CREATE FUNCTION public.mark_privacy_archive_loaded(inventory text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF session_user<>'stitch_restore' OR EXISTS(SELECT FROM pg_roles WHERE rolname='stitch_app' AND rolcanlogin)
   OR inventory IS NULL OR inventory !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'Invalid archive identity'; END IF;
 UPDATE public.privacy_restore SET archive=inventory WHERE id AND pending AND archive IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Restore target is not empty'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.mark_privacy_archive_loaded(text) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.begin_person_replay() RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE inventory text;
BEGIN
 IF session_user<>'stitch_restore' OR EXISTS(SELECT FROM pg_roles WHERE rolname='stitch_app' AND rolcanlogin)
 THEN RAISE EXCEPTION 'Keep the restore target closed'; END IF;
 UPDATE public.privacy_restore SET pending=true WHERE id AND archive IS NOT NULL RETURNING archive INTO inventory;
 IF NOT FOUND THEN RAISE EXCEPTION 'No archive has been loaded'; END IF;
 RETURN inventory;
END $$;
REVOKE ALL ON FUNCTION public.begin_person_replay() FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.privacy_recovery_ready() RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS(SELECT FROM public.privacy_restore WHERE pending)
$$;
REVOKE ALL ON FUNCTION public.privacy_recovery_ready() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.privacy_recovery_ready() TO stitch_app;
--> statement-breakpoint
CREATE FUNCTION public.finish_replayed_erasure(studio uuid, target uuid, intent uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF session_user<>'stitch_restore' OR EXISTS(SELECT FROM pg_roles WHERE rolname='stitch_app' AND rolcanlogin)
   OR NOT EXISTS(SELECT FROM public.privacy_restore WHERE id AND pending AND archive IS NOT NULL)
   OR EXISTS(SELECT FROM public.person p WHERE (p.workspace,p.id)=(studio,target) AND NOT p.erased)
 THEN RAISE EXCEPTION 'Keep the restore target closed'; END IF;
 UPDATE public.receipt r SET operation='privacy:erased'
 WHERE (r.workspace,r.resource,r.command,r.operation)=(studio,target,intent,'privacy:pending');
END $$;
REVOKE ALL ON FUNCTION public.finish_replayed_erasure(uuid,uuid,uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.finish_person_replay() RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF session_user<>'stitch_restore' OR EXISTS(SELECT FROM pg_roles WHERE rolname='stitch_app' AND rolcanlogin)
   OR NOT EXISTS(SELECT FROM public.privacy_restore WHERE id AND pending AND archive IS NOT NULL)
   OR EXISTS(SELECT FROM public.receipt WHERE operation='privacy:pending')
 THEN RAISE EXCEPTION 'Restore replay has not been reconciled'; END IF;
 UPDATE public.privacy_restore SET pending=false WHERE id;
END $$;
REVOKE ALL ON FUNCTION public.finish_person_replay() FROM PUBLIC;
