CREATE TABLE "preparation" (
	"workspace" uuid NOT NULL,
	"item" uuid NOT NULL,
	"wearer" uuid NOT NULL,
	"version" integer NOT NULL,
	"basis" integer NOT NULL,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	"data" jsonb NOT NULL,
	"saved" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "preparation_workspace_item_version_pk" PRIMARY KEY("workspace","item","version"),
	CONSTRAINT "preparation_workspace_actor_command_unique" UNIQUE("workspace","actor","command"),
	CONSTRAINT "preparation_snapshot" CHECK ("preparation"."version">0 and "preparation"."basis">0 and jsonb_typeof("preparation"."data")='object')
);
--> statement-breakpoint
ALTER TABLE "preparation" ADD CONSTRAINT "preparation_workspace_item_order_item_workspace_id_fk" FOREIGN KEY ("workspace","item") REFERENCES "public"."order_item"("workspace","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preparation" ADD CONSTRAINT "preparation_workspace_wearer_person_workspace_id_fk" FOREIGN KEY ("workspace","wearer") REFERENCES "public"."person"("workspace","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Changing wearer also invalidates the item measurement basis, even if the
-- earlier wearer is later assigned again. Earlier revisions keep their wearer.
CREATE OR REPLACE FUNCTION advance_sample_basis_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
 IF ROW(NEW.job, NEW.custom, NEW.design, NEW.fit, NEW.cloth, NEW.instructions, NEW.wearer)
    IS DISTINCT FROM ROW(OLD.job, OLD.custom, OLD.design, OLD.fit, OLD.cloth, OLD.instructions, OLD.wearer) THEN
  NEW.sample_basis_version := OLD.sample_basis_version + 1;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER advance_sample_basis_version
BEFORE UPDATE OF job, custom, design, fit, cloth, instructions, wearer ON order_item
FOR EACH ROW EXECUTE FUNCTION advance_sample_basis_version();

ALTER TABLE preparation ENABLE ROW LEVEL SECURITY;
ALTER TABLE preparation FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON preparation TO stitch_app USING (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid
 AND EXISTS(SELECT FROM owner o WHERE o.workspace=preparation.workspace AND o.active AND o.actor=current_setting('app.actor',true))
) WITH CHECK (
 workspace=nullif(current_setting('app.workspace',true),'')::uuid AND actor=current_setting('app.actor',true)
 AND EXISTS(SELECT FROM owner o WHERE o.workspace=preparation.workspace AND o.active AND o.actor=preparation.actor)
 AND EXISTS(SELECT FROM order_item i WHERE (i.workspace,i.id,i.wearer,i.sample_basis_version)=
  (preparation.workspace,preparation.item,preparation.wearer,preparation.basis) AND i.quantity=1)
);
CREATE POLICY provision ON preparation TO stitch_migrate USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON preparation TO stitch_app;
CREATE OR REPLACE VIEW foundation_version AS SELECT 16 AS version;
