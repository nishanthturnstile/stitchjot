CREATE TABLE "owner" (
	"actor" text PRIMARY KEY NOT NULL,
	"workspace" uuid NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "owner_workspace_unique" UNIQUE("workspace")
);
--> statement-breakpoint
CREATE TABLE "receipt" (
	"workspace" uuid NOT NULL,
	"actor" text NOT NULL,
	"command" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"operation" text NOT NULL,
	"version" integer NOT NULL,
	CONSTRAINT "receipt_workspace_actor_command_pk" PRIMARY KEY("workspace","actor","command")
);
--> statement-breakpoint
CREATE TABLE "throttle" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"starts" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace" (
	"id" uuid PRIMARY KEY NOT NULL,
	"zone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"unit" text,
	"version" integer DEFAULT 0 NOT NULL,
	"saved" timestamp with time zone,
	CONSTRAINT "valid_unit" CHECK ("workspace"."unit" in ('in','cm')),
	CONSTRAINT "valid_version" CHECK ("workspace"."version" >= 0)
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "owner" ADD CONSTRAINT "owner_actor_user_id_fk" FOREIGN KEY ("actor") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner" ADD CONSTRAINT "owner_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt" ADD CONSTRAINT "receipt_workspace_workspace_id_fk" FOREIGN KEY ("workspace") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt" ADD CONSTRAINT "receipt_actor_user_id_fk" FOREIGN KEY ("actor") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");
--> statement-breakpoint
GRANT SELECT ON "user", account, owner, workspace, receipt TO stitch_app;
GRANT SELECT, INSERT, DELETE ON session TO stitch_app;
GRANT SELECT, INSERT, UPDATE ON throttle TO stitch_app;
GRANT UPDATE(unit,version,saved) ON workspace TO stitch_app;
GRANT INSERT ON receipt TO stitch_app;
ALTER TABLE owner ENABLE ROW LEVEL SECURITY;
ALTER TABLE owner FORCE ROW LEVEL SECURITY;
CREATE POLICY lookup ON owner FOR SELECT TO stitch_app USING (active AND actor=current_setting('app.actor',true));
CREATE POLICY provision ON owner TO stitch_migrate USING (true) WITH CHECK (true);
ALTER TABLE workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace FORCE ROW LEVEL SECURITY;
CREATE POLICY provision ON workspace TO stitch_migrate USING (true) WITH CHECK (true);
CREATE POLICY scoped ON workspace TO stitch_app USING
 (id=nullif(current_setting('app.workspace',true),'')::uuid AND EXISTS (SELECT FROM owner WHERE workspace=workspace.id))
 WITH CHECK (id=nullif(current_setting('app.workspace',true),'')::uuid AND EXISTS (SELECT FROM owner WHERE workspace=workspace.id));
ALTER TABLE receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipt FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON receipt TO stitch_app USING
 (workspace=nullif(current_setting('app.workspace',true),'')::uuid AND actor=current_setting('app.actor',true) AND EXISTS (SELECT FROM owner WHERE workspace=receipt.workspace))
 WITH CHECK (workspace=nullif(current_setting('app.workspace',true),'')::uuid AND actor=current_setting('app.actor',true) AND EXISTS (SELECT FROM owner WHERE workspace=receipt.workspace));
CREATE VIEW foundation_version AS SELECT 1 AS version;
GRANT SELECT ON foundation_version TO stitch_app;
