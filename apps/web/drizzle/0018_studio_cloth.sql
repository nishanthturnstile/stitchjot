ALTER TABLE "customer_property" ALTER COLUMN "owner" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_property" ADD CONSTRAINT "studio_cloth" CHECK ("customer_property"."owner" is not null or ("customer_property"."kind"='Cloth' and "customer_property"."returned" is null));
--> statement-breakpoint
CREATE OR REPLACE VIEW foundation_version AS SELECT 18 AS version;
