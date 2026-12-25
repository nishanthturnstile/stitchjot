CREATE TABLE "operator_audit" (
	"approval" uuid PRIMARY KEY NOT NULL,
	"workspace" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recovery_code" (
	"workspace" uuid NOT NULL,
	"actor" text NOT NULL,
	"verifier" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	"used" timestamp with time zone,
	"revoked" timestamp with time zone,
	CONSTRAINT "recovery_code_workspace_actor_verifier_pk" PRIMARY KEY("workspace","actor","verifier")
);
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "security_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "operator_audit" ADD CONSTRAINT "operator_audit_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_code" ADD CONSTRAINT "recovery_code_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_code" ADD CONSTRAINT "recovery_code_actor_owner_actor_fk" FOREIGN KEY ("actor") REFERENCES "public"."owner"("actor") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX one_credential ON account(user_id) WHERE provider_id='credential';
ALTER TABLE recovery_code ADD CONSTRAINT verifier_format CHECK (verifier ~ '^[0-9a-f]{64}$');
CREATE INDEX live_recovery ON recovery_code(workspace,actor,expires) WHERE used IS NULL AND revoked IS NULL;
ALTER TABLE recovery_code ENABLE ROW LEVEL SECURITY;
ALTER TABLE recovery_code FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON recovery_code TO stitch_app USING (
    workspace=nullif(current_setting('app.workspace',true),'')::uuid
    AND actor=current_setting('app.actor',true)
    AND EXISTS (SELECT FROM owner o WHERE o.workspace=recovery_code.workspace AND o.actor=recovery_code.actor))
 WITH CHECK (
    workspace=nullif(current_setting('app.workspace',true),'')::uuid
    AND actor=current_setting('app.actor',true)
    AND EXISTS (SELECT FROM owner o WHERE o.workspace=recovery_code.workspace AND o.actor=recovery_code.actor));
CREATE POLICY provision ON recovery_code TO stitch_migrate USING (true) WITH CHECK (true);
ALTER TABLE operator_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE operator_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY provision ON operator_audit TO stitch_migrate USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE(used,revoked) ON recovery_code TO stitch_app;
GRANT UPDATE(security_version) ON workspace TO stitch_app;
GRANT UPDATE(password,updated_at) ON account TO stitch_app;
--> statement-breakpoint
-- A separate, manually provisioned role may only replace access with a
-- short-lived challenge for an existing active mapping. Never create a user.
CREATE FUNCTION public.assist(target text, studio_id uuid, address text, reference uuid, digest text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM 1 FROM public.workspace w JOIN public.owner o ON o.workspace=w.id
    JOIN public."user" u ON u.id=o.actor
    WHERE w.id=studio_id AND o.active AND u.id=target AND u.email=address FOR UPDATE OF w,o;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refused'; END IF;
  INSERT INTO public.operator_audit(approval,workspace) VALUES(reference,studio_id);
  UPDATE public.account SET password=NULL,updated_at=now()
    WHERE user_id=target AND account_id=target AND provider_id='credential';
  IF NOT FOUND THEN RAISE EXCEPTION 'Refused'; END IF;
  DELETE FROM public.session WHERE user_id=target;
  UPDATE public.recovery_code SET revoked=now()
    WHERE workspace=studio_id AND actor=target AND used IS NULL AND revoked IS NULL;
  INSERT INTO public.recovery_code(workspace,actor,verifier,expires)
    VALUES(studio_id,target,digest,clock_timestamp()+interval '15 minutes');
  UPDATE public.workspace SET security_version=security_version+1 WHERE id=studio_id;
END;
$$;
REVOKE ALL ON FUNCTION public.assist(text,uuid,text,uuid,text) FROM PUBLIC;
CREATE OR REPLACE VIEW foundation_version AS SELECT 3 AS version;
