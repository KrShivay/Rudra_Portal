-- Preserve options and role mappings, including any that predated this migration.
DROP FUNCTION IF EXISTS sales.lock_overdue_loan(uuid);
--> statement-breakpoint
ALTER TABLE "sales"."visits"
  DROP CONSTRAINT IF EXISTS "sales_visits_overdue_payment_check",
  DROP CONSTRAINT IF EXISTS "sales_visits_visit_photo_check",
  DROP COLUMN IF EXISTS "alternate_mobile",
  DROP COLUMN IF EXISTS "pincode",
  DROP COLUMN IF EXISTS "shop_address",
  DROP COLUMN IF EXISTS "non_payment_reason",
  DROP COLUMN IF EXISTS "payment_proof_file_id",
  DROP COLUMN IF EXISTS "payment_amount_paise",
  DROP COLUMN IF EXISTS "payment_made";
--> statement-breakpoint
ALTER TABLE "public"."sdk_option_items"
  DROP COLUMN IF EXISTS "requires_next_date";
