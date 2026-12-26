ALTER TABLE "sample_revision" DROP CONSTRAINT "sample_snapshot";--> statement-breakpoint
ALTER TABLE "order_item" ADD COLUMN "sample_basis_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sample_revision" ADD COLUMN "basis_version" integer;--> statement-breakpoint
ALTER TABLE "sample_revision" ADD COLUMN "replacement" text;--> statement-breakpoint
CREATE UNIQUE INDEX "sample_cancel_scope" ON "receipt" USING btree ("workspace","actor","fingerprint") WHERE "receipt"."operation"='sample:cancel';--> statement-breakpoint
ALTER TABLE "sample_revision" ADD CONSTRAINT "sample_snapshot" CHECK ("sample_revision"."version">0 and "sample_revision"."action" in ('assess','reassess','continue','correct','retake','copy') and ("sample_revision"."target" is not null)=("sample_revision"."action" in ('correct','retake','copy') and ("sample_revision"."replacement" is not null)=("sample_revision"."action"='retake') and ("sample_revision"."basis_version" is null or "sample_revision"."basis_version">0)) and jsonb_typeof("sample_revision"."assessment")='object' and jsonb_typeof("sample_revision"."observations")='array' and jsonb_typeof("sample_revision"."proposals")='array');
--> statement-breakpoint
-- Existing sample revisions have no evidence about the item's design at capture.
-- Leave their basis version NULL so they remain readable as history.
CREATE FUNCTION advance_sample_basis_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
 IF ROW(NEW.job, NEW.custom, NEW.design, NEW.fit, NEW.cloth, NEW.instructions)
    IS DISTINCT FROM
    ROW(OLD.job, OLD.custom, OLD.design, OLD.fit, OLD.cloth, OLD.instructions) THEN
  NEW.sample_basis_version := OLD.sample_basis_version + 1;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER advance_sample_basis_version
BEFORE UPDATE OF job, custom, design, fit, cloth, instructions ON order_item
FOR EACH ROW EXECUTE FUNCTION advance_sample_basis_version();
CREATE OR REPLACE VIEW foundation_version AS SELECT 15 AS version;
