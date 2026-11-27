ALTER TABLE "service_catalogue" DROP CONSTRAINT "service_catalogue_code_check";--> statement-breakpoint
ALTER TABLE "service_catalogue" ADD CONSTRAINT "service_catalogue_code_check" CHECK ("service_catalogue"."code" in ('recharge','bbps','bc','settlement','aeps','upi','pg'));--> statement-breakpoint
INSERT INTO "service_catalogue" ("code", "title_key", "icon", "route", "remote", "sort_order") VALUES
  ('pg', 'services.pg', 'card', '/pg', 'pg', 70)
ON CONFLICT ("code") DO NOTHING;
