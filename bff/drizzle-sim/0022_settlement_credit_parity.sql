CREATE TABLE "credit_request_edits" (
	"client_ref" uuid NOT NULL,
	"transaction_id" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"previous_utr" text,
	"previous_deposit_date" date,
	"utr" text,
	"deposit_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_request_edits_agent_id_client_ref_pk" PRIMARY KEY("agent_id","client_ref")
);
--> statement-breakpoint
DROP INDEX "settlement_accounts_active_idx";
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ALTER COLUMN "payout_allowed_at" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD COLUMN "remarks" text;
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD COLUMN "slip_id" uuid;
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD COLUMN "manual_request_hash" text;
--> statement-breakpoint
ALTER TABLE "settlement_verifications" ADD COLUMN "account_id" uuid;
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "credit_deposit_date" date;
--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_accounts_active_idx" ON "settlement_accounts" USING btree ("agent_id","ifsc","account_hash") WHERE "settlement_accounts"."deleted_at" is null and "settlement_accounts"."status" in ('active', 'pending');
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD CONSTRAINT "settlement_accounts_slip_id_unique" UNIQUE("slip_id");
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD CONSTRAINT "settlement_accounts_status_check" CHECK ("settlement_accounts"."status" in ('active', 'pending', 'denied'));
