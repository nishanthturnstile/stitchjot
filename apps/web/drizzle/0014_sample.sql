CREATE TABLE "sample_revision" (
	"workspace" uuid NOT NULL,
	"item" uuid NOT NULL,
	"wearer" uuid NOT NULL,
	"article" uuid NOT NULL,
	"version" integer NOT NULL,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	"day" date NOT NULL,
	"job" text NOT NULL,
	"custom" text NOT NULL,
	"protocol" text NOT NULL,
	"action" text NOT NULL,
	"target" text,
	"assessment" jsonb NOT NULL,
	"observations" jsonb NOT NULL,
	"proposals" jsonb NOT NULL,
	"saved" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sample_revision_workspace_article_version_pk" PRIMARY KEY("workspace","article","version"),
	CONSTRAINT "sample_revision_workspace_actor_command_unique" UNIQUE("workspace","actor","command"),
	CONSTRAINT "sample_snapshot" CHECK ("sample_revision"."version">0 and "sample_revision"."action" in ('assess','continue','correct','copy') and ("sample_revision"."target" is not null)=("sample_revision"."action" in ('correct','copy')) and jsonb_typeof("sample_revision"."assessment")='object' and jsonb_typeof("sample_revision"."observations")='array' and jsonb_typeof("sample_revision"."proposals")='array')
);
--> statement-breakpoint
ALTER TABLE "customer_property" ADD CONSTRAINT "customer_property_workspace_item_id_wearer_unique" UNIQUE("workspace","item","id","wearer");--> statement-breakpoint
ALTER TABLE "sample_revision" ADD CONSTRAINT "sample_intake" FOREIGN KEY ("workspace","item","article","wearer") REFERENCES "public"."customer_property"("workspace","item","id","wearer") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE sample_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE sample_revision FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sample_revision TO stitch_app USING (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid
 AND EXISTS (SELECT FROM owner o WHERE o.workspace=sample_revision.workspace AND o.active AND o.actor=current_setting('app.actor',true))
) WITH CHECK (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid AND actor=current_setting('app.actor',true)
 AND EXISTS (SELECT FROM owner o WHERE o.workspace=sample_revision.workspace AND o.active AND o.actor=sample_revision.actor)
 AND EXISTS (SELECT FROM customer_property a
  WHERE (a.workspace,a.item,a.wearer,a.id)=(sample_revision.workspace,sample_revision.item,sample_revision.wearer,sample_revision.article)
  AND a.kind='Sample garment' AND a.returned IS NULL AND a.received<=sample_revision.day)
);
CREATE POLICY provision ON sample_revision TO stitch_migrate USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON sample_revision TO stitch_app;
CREATE OR REPLACE VIEW foundation_version AS SELECT 14 AS version;
