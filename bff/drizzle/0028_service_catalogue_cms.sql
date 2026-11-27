ALTER TABLE "service_catalogue" DROP CONSTRAINT "service_catalogue_code_check";--> statement-breakpoint
ALTER TABLE "service_catalogue" ADD CONSTRAINT "service_catalogue_code_check" CHECK ("service_catalogue"."code" in ('recharge','bbps','bc','settlement','aeps','upi','pg','insurance','cms'));--> statement-breakpoint
INSERT INTO "service_catalogue" ("code", "title_key", "icon", "route", "remote", "sort_order") VALUES
  ('cms', 'services.cms', 'payments', '/cms', 'cms', 90)
ON CONFLICT ("code") DO NOTHING;
