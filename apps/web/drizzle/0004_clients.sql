CREATE TABLE "attachment" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"subject" uuid NOT NULL,
	"object" uuid NOT NULL,
	"bytes" integer NOT NULL,
	"checksum" text NOT NULL,
	"mime" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"saved" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attachment_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "attachment_object_unique" UNIQUE("object"),
	CONSTRAINT "photo_limits" CHECK ("attachment"."bytes" between 1 and 2097152 and "attachment"."mime"='image/webp' and "attachment"."checksum" ~ '^[0-9a-f]{64}$' and "attachment"."width" between 1 and 2048 and "attachment"."height" between 1 and 2048)
);
--> statement-breakpoint
CREATE TABLE "person" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"contact" uuid,
	"root" boolean NOT NULL,
	"parent_root" boolean DEFAULT true NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"digits" text NOT NULL,
	"address" text NOT NULL,
	"email" text NOT NULL,
	"whatsapp" text NOT NULL,
	"preferences" text NOT NULL,
	"instructions" text NOT NULL,
	"minor" boolean NOT NULL,
	"archived" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"saved" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "person_workspace_id_root_unique" UNIQUE("workspace","id","root"),
	CONSTRAINT "family_shape" CHECK ("person"."parent_root" and "person"."root"=("person"."contact" is null) and ("person"."root" or "person"."archived" is null) and "person"."version">0 and length(trim("person"."name")) between 1 and 100),
	CONSTRAINT "contact_phone" CHECK ("person"."digits"=regexp_replace("person"."phone",'[^0-9]','','g') and (case when "person"."root" then length("person"."digits") between 6 and 15 else "person"."phone"='' and "person"."address"='' and "person"."email"='' and "person"."whatsapp"='' end))
);
--> statement-breakpoint
CREATE TABLE "photo_consent" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"subject" uuid NOT NULL,
	"actor" text NOT NULL,
	"capture" boolean NOT NULL,
	"sharing" boolean DEFAULT false NOT NULL,
	"revision" integer NOT NULL,
	"recorded" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photo_consent_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "photo_consent_workspace_subject_id_unique" UNIQUE("workspace","subject","id"),
	CONSTRAINT "capture_only" CHECK ("photo_consent"."capture" and not "photo_consent"."sharing" and "photo_consent"."revision">0)
);
--> statement-breakpoint
CREATE TABLE "upload_attempt" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "upload_attempt_workspace_id_pk" PRIMARY KEY("workspace","id"),
	CONSTRAINT "upload_attempt_id_unique" UNIQUE("id"),
	CONSTRAINT "attempt_state" CHECK ("upload_attempt"."state" in ('pending','discard','committed'))
);
--> statement-breakpoint
ALTER TABLE "receipt" ADD COLUMN "resource" uuid;--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_workspace_subject_id_photo_consent_workspace_subject_id_fk" FOREIGN KEY ("workspace","subject","id") REFERENCES "public"."photo_consent"("workspace","subject","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_workspace_contact_parent_root_person_workspace_id_root_fk" FOREIGN KEY ("workspace","contact","parent_root") REFERENCES "public"."person"("workspace","id","root") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "photo_consent" ADD CONSTRAINT "photo_consent_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_consent" ADD CONSTRAINT "photo_consent_actor_owner_actor_fk" FOREIGN KEY ("actor") REFERENCES "public"."owner"("actor") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_consent" ADD CONSTRAINT "photo_consent_workspace_subject_person_workspace_id_fk" FOREIGN KEY ("workspace","subject") REFERENCES "public"."person"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_attempt" ADD CONSTRAINT "upload_attempt_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_attempt" ADD CONSTRAINT "upload_attempt_actor_owner_actor_fk" FOREIGN KEY ("actor") REFERENCES "public"."owner"("actor") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachment_workspace_subject_index" ON "attachment" USING btree ("workspace","subject");--> statement-breakpoint
CREATE INDEX "person_workspace_contact_index" ON "person" USING btree ("workspace","contact");--> statement-breakpoint
CREATE INDEX "person_workspace_digits_index" ON "person" USING btree ("workspace","digits");--> statement-breakpoint
CREATE INDEX "person_workspace_name_index" ON "person" USING btree ("workspace","name");--> statement-breakpoint
CREATE INDEX "upload_attempt_workspace_actor_command_index" ON "upload_attempt" USING btree ("workspace","actor","command");
--> statement-breakpoint
DO $$
DECLARE rel text; guard text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['person','photo_consent','attachment','upload_attempt'] LOOP
  guard := format('workspace=nullif(current_setting(''app.workspace'',true),'''')::uuid AND EXISTS (SELECT FROM public.owner o WHERE o.workspace=%I.workspace AND o.active AND o.actor=current_setting(''app.actor'',true))',rel);
  IF rel IN ('photo_consent','upload_attempt') THEN
   guard := guard || ' AND actor=current_setting(''app.actor'',true)';
  END IF;
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY scoped ON %I TO stitch_app USING (%s) WITH CHECK (%s)',rel,guard,guard);
  EXECUTE format('CREATE POLICY provision ON %I TO stitch_migrate USING (true) WITH CHECK (true)',rel);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON person,photo_consent,attachment,upload_attempt TO stitch_app;
GRANT UPDATE(name,phone,digits,email,address,whatsapp,preferences,instructions,minor,archived,version,saved) ON person TO stitch_app;
GRANT UPDATE(state),DELETE ON upload_attempt TO stitch_app;
CREATE UNIQUE INDEX one_pending_upload ON upload_attempt(workspace,actor,command) WHERE state='pending';
CREATE OR REPLACE VIEW foundation_version AS SELECT 5 AS version;
