ALTER TABLE "credit_accounts" ADD COLUMN "deposit_details" jsonb;--> statement-breakpoint
ALTER TABLE "credit_accounts" ADD COLUMN "cash_branches" jsonb DEFAULT '[]'::jsonb NOT NULL;