CREATE TABLE "sitting" (
	"workspace" uuid NOT NULL,
	"id" uuid NOT NULL,
	"version" integer NOT NULL,
	"wearer" uuid NOT NULL,
	"item" uuid,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	"day" date NOT NULL,
	"garment" text NOT NULL,
 "style" text NOT NULL,
	"protocol" text NOT NULL,
	"action" text NOT NULL,
	"target" text,
	"observations" jsonb NOT NULL,
	"saved" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sitting_workspace_id_version_pk" PRIMARY KEY("workspace","id","version"),
	CONSTRAINT "sitting_workspace_actor_command_unique" UNIQUE("workspace","actor","command"),
	CONSTRAINT "sitting_revision" CHECK ("sitting"."version">0 and ("sitting"."version"=1)=("sitting"."action"='new') and "sitting"."action" in ('new','continue','correct') and ("sitting"."target" is not null)=("sitting"."action"='correct') and jsonb_typeof("sitting"."observations")='array')
);
--> statement-breakpoint
ALTER TABLE "sitting" ADD CONSTRAINT "sitting_workspace_wearer_person_workspace_id_fk" FOREIGN KEY ("workspace","wearer") REFERENCES "public"."person"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sitting" ADD CONSTRAINT "sitting_workspace_item_order_item_workspace_id_fk" FOREIGN KEY ("workspace","item") REFERENCES "public"."order_item"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sitting_workspace_wearer_day_index" ON "sitting" USING btree ("workspace","wearer","day");
--> statement-breakpoint
ALTER TABLE sitting ENABLE ROW LEVEL SECURITY;
ALTER TABLE sitting FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON sitting TO stitch_app USING (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid
 AND EXISTS (SELECT FROM owner o WHERE o.workspace=sitting.workspace AND o.active AND o.actor=current_setting('app.actor',true))
) WITH CHECK (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid AND actor=current_setting('app.actor',true)
 AND EXISTS (SELECT FROM owner o WHERE o.workspace=sitting.workspace AND o.active AND o.actor=sitting.actor)
 AND (item IS NULL OR EXISTS (SELECT FROM order_item i WHERE (i.workspace,i.id,i.wearer)=(sitting.workspace,sitting.item,sitting.wearer)))
);
CREATE POLICY provision ON sitting TO stitch_migrate USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON sitting TO stitch_app;
CREATE OR REPLACE VIEW foundation_version AS SELECT 12 AS version;
