CREATE TABLE "settlement_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"account_hash" text NOT NULL,
	"account_masked" text NOT NULL,
	"bank_name" text NOT NULL,
	"ifsc" text NOT NULL,
	"holder_name" text NOT NULL,
	"added_at" timestamp with time zone NOT NULL,
	"payout_allowed_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "settlement_quotes" (
	"ref" text PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"gst" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_by" uuid
);
--> statement-breakpoint
CREATE TABLE "settlement_verifications" (
	"ref" text PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"account_hash" text NOT NULL,
	"ifsc" text NOT NULL,
	"verified_name" text NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "settlement_transfer_amount" bigint;--> statement-breakpoint
ALTER TABLE "settlement_quotes" ADD CONSTRAINT "settlement_quotes_account_id_settlement_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."settlement_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_verifications" ADD CONSTRAINT "settlement_verifications_ref_transactions_id_fk" FOREIGN KEY ("ref") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "settlement_accounts_agent_idx" ON "settlement_accounts" USING btree ("agent_id","added_at");--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_accounts_active_idx" ON "settlement_accounts" USING btree ("agent_id","ifsc","account_hash") WHERE "settlement_accounts"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "settlement_quotes_agent_idx" ON "settlement_quotes" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "settlement_quotes_expiry_idx" ON "settlement_quotes" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "settlement_verifications_agent_idx" ON "settlement_verifications" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "transactions_settlement_agent_day_idx" ON "transactions" USING btree ("agent_id","created_at") WHERE "transactions"."settlement_transfer_amount" is not null;