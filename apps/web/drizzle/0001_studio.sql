ALTER TABLE "workspace" ADD COLUMN "studio" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "tailor" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "onboarded" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- Existing owners keep their unit and history, and supply the missing profile on next login.
ALTER TABLE workspace ADD CONSTRAINT studio_details CHECK (
  (studio IS NULL AND tailor IS NULL AND NOT onboarded) OR
  (studio IS NOT NULL AND tailor IS NOT NULL AND
   length(btrim(studio)) BETWEEN 1 AND 80 AND length(btrim(tailor)) BETWEEN 1 AND 60
   AND (NOT onboarded OR unit IS NOT NULL))
);
CREATE UNIQUE INDEX user_normalized_email ON public."user" (lower(btrim(email)));
GRANT INSERT ON public."user", public.account TO stitch_app;
GRANT UPDATE(studio,tailor,onboarded) ON workspace TO stitch_app;
--> statement-breakpoint
-- Never accept a caller-supplied workspace. The operational bootstrap role
-- has its own guarded resume path; only web registrations run this trigger.
CREATE FUNCTION public.new_studio() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE new_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.workspace(id) VALUES (new_id);
  INSERT INTO public.owner(actor,workspace) VALUES (NEW.id,new_id);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.new_studio() FROM PUBLIC;
CREATE TRIGGER new_studio_after_signup AFTER INSERT ON public."user"
FOR EACH ROW WHEN (current_user = 'stitch_app') EXECUTE FUNCTION public.new_studio();
CREATE OR REPLACE VIEW foundation_version AS SELECT 2 AS version;
