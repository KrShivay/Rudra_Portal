DROP INDEX IF EXISTS "sales"."sales_leads_application_idx";
--> statement-breakpoint
ALTER TABLE "public"."onboarding_bindings"
  DROP COLUMN IF EXISTS "assist_ticket_id",
  DROP COLUMN IF EXISTS "assist_employee_id",
  DROP COLUMN IF EXISTS "assist_lead_id",
  DROP COLUMN IF EXISTS "assisted_by_ref";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."assist_tickets";
