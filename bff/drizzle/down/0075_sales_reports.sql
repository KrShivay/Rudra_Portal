-- Role mappings stay, as in the other down files of this module.
ALTER TABLE IF EXISTS "sales"."report_definitions"
  DROP CONSTRAINT IF EXISTS "sales_report_definitions_published_fk";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."report_versions";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."report_definitions";
