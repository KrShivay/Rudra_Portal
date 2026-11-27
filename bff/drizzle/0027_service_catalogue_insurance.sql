ALTER TABLE "service_catalogue" DROP CONSTRAINT "service_catalogue_code_check";--> statement-breakpoint
ALTER TABLE "service_catalogue" ADD CONSTRAINT "service_catalogue_code_check" CHECK ("service_catalogue"."code" in ('recharge','bbps','bc','settlement','aeps','upi','pg','insurance'));--> statement-breakpoint
INSERT INTO "service_catalogue" ("code", "title_key", "icon", "route", "remote", "sort_order") VALUES
  ('insurance', 'services.insurance', 'shield', '/insurance', 'insurance', 80)
ON CONFLICT ("code") DO NOTHING;