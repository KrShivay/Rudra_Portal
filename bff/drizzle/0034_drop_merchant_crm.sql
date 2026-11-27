ALTER TABLE "admin"."backoffice_users" DROP CONSTRAINT "backoffice_users_kyc_grants_check";--> statement-breakpoint
UPDATE "admin"."backoffice_users"
SET "grants" = array_remove("grants", 'kyc_crm_merchant')
WHERE 'kyc_crm_merchant' = ANY ("grants");--> statement-breakpoint
ALTER TABLE "admin"."backoffice_users" ADD CONSTRAINT "backoffice_users_kyc_grants_check" CHECK (array_position("admin"."backoffice_users"."grants", null) is null and "admin"."backoffice_users"."grants" <@ ARRAY['kyc_crm_agent','kyc_profile_edit','kyc_document_verification']::text[]);
