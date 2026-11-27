CREATE TABLE "service_catalogue" (
	"code" text PRIMARY KEY NOT NULL,
	"title_key" text NOT NULL,
	"icon" text NOT NULL,
	"route" text NOT NULL,
	"remote" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_catalogue_code_check" CHECK ("service_catalogue"."code" in ('recharge','bbps','bc','settlement','aeps')),
	CONSTRAINT "service_catalogue_route_check" CHECK ("service_catalogue"."route" ~ '^/[a-z0-9/_-]*$'),
	CONSTRAINT "service_catalogue_remote_check" CHECK ("service_catalogue"."remote" ~ '^[a-z][a-z0-9_]*$')
);
--> statement-breakpoint
INSERT INTO "service_catalogue" ("code", "title_key", "icon", "route", "remote", "sort_order") VALUES
  ('recharge', 'services.recharge', 'smartphone', '/recharge', 'dashboard', 10),
  ('bbps', 'services.bbps', 'receipt', '/bbps', 'dashboard', 20),
  ('bc', 'services.bc', 'bank', '/bc', 'dashboard', 30),
  ('settlement', 'services.settlement', 'swap', '/settlement', 'dashboard', 40),
  ('aeps', 'services.aeps', 'fingerprint', '/aeps', 'dashboard', 50);
