ALTER TABLE "public"."onboarding_documents" DROP COLUMN IF EXISTS "removed_at";
ALTER TABLE "public"."dmt_beneficiary_accounts" DROP COLUMN IF EXISTS "removed_at";
ALTER TABLE "public"."service_incidents" DROP COLUMN IF EXISTS "removed_at";
ALTER TABLE "admin"."downloads" DROP COLUMN IF EXISTS "removed_at";
ALTER TABLE "admin"."notices" DROP COLUMN IF EXISTS "removed_at";
ALTER TABLE "admin"."banners" DROP COLUMN IF EXISTS "removed_at";
