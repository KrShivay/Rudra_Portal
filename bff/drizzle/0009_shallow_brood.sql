CREATE SCHEMA "admin";
--> statement-breakpoint
CREATE TABLE "admin"."backoffice_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"password_hash" text NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"must_change" boolean DEFAULT true NOT NULL,
	"generation" integer DEFAULT 0 NOT NULL,
	"disabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "backoffice_users_role_check" CHECK ("admin"."backoffice_users"."role" in ('admin','manager','officer','support')),
	CONSTRAINT "backoffice_users_failed_count_check" CHECK ("admin"."backoffice_users"."failed_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "admin"."banners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"link_route" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "banners_link_route_check" CHECK ("admin"."banners"."link_route" ~ '^/[a-z0-9/_-]*$'),
	CONSTRAINT "banners_date_range_check" CHECK ("admin"."banners"."ends_at" is null or "admin"."banners"."ends_at" > "admin"."banners"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "admin"."notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"severity" text NOT NULL,
	CONSTRAINT "notices_severity_check" CHECK ("admin"."notices"."severity" in ('info','warning','critical')),
	CONSTRAINT "notices_date_range_check" CHECK ("admin"."notices"."ends_at" is null or "admin"."notices"."ends_at" > "admin"."notices"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "admin"."banners" ADD CONSTRAINT "banners_updated_by_backoffice_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "admin"."backoffice_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin"."notices" ADD CONSTRAINT "notices_updated_by_backoffice_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "admin"."backoffice_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "backoffice_users_email_lower_idx" ON "admin"."backoffice_users" USING btree (lower("email"));