-- Rows are never deleted: removing one records the time, and readers skip it.
ALTER TABLE "admin"."banners" ADD COLUMN "removed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "admin"."notices" ADD COLUMN "removed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "admin"."downloads" ADD COLUMN "removed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "public"."service_incidents" ADD COLUMN "removed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "public"."dmt_beneficiary_accounts" ADD COLUMN "removed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "public"."onboarding_documents" ADD COLUMN "removed_at" timestamp with time zone;
