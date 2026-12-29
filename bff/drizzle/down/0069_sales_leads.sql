DROP TABLE IF EXISTS "public"."sdk_option_history";
--> statement-breakpoint
ALTER TABLE "public"."sdk_option_items" DROP COLUMN IF EXISTS "label_hi";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."lead_events";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."leads";
