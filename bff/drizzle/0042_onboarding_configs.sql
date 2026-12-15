CREATE TABLE "onboarding_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"status" text NOT NULL,
	"body" jsonb NOT NULL,
	"checksum" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "onboarding_configs_version_unique" UNIQUE("version"),
	CONSTRAINT "onboarding_configs_status_check" CHECK ("onboarding_configs"."status" in ('draft','published','retired'))
);
--> statement-breakpoint
ALTER TABLE "onboarding_bindings" ADD COLUMN "config_version" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "onboarding_configs_single_published_idx" ON "onboarding_configs" USING btree ("status") WHERE "onboarding_configs"."status" = 'published';