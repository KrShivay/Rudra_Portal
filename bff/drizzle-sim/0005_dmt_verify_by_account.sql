ALTER TABLE "dmt_transfers" ALTER COLUMN "beneficiary_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "dmt_transfers" ADD COLUMN "account_hash" text;--> statement-breakpoint
ALTER TABLE "dmt_transfers" ADD COLUMN "ifsc" text;--> statement-breakpoint
ALTER TABLE "dmt_transfers" ADD COLUMN "verification_used_at" timestamp with time zone;