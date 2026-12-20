ALTER TABLE "cms_payments" ADD COLUMN "kind" text NOT NULL DEFAULT 'biller';
--> statement-breakpoint
ALTER TABLE "cms_payments" ADD COLUMN "employee_challenge" jsonb;
