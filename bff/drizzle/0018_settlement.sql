CREATE TABLE "settlement_accounts" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"account_number_enc" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settlement_receipts" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"account_id" uuid,
	"account_number_enc" text NOT NULL,
	"ifsc" text NOT NULL,
	"bank_name" text NOT NULL,
	"holder_name" text,
	"mode" text,
	"amount" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"gst" bigint NOT NULL,
	"quote_ref" text,
	"verification_ref_enc" text,
	"utr" text
);
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD CONSTRAINT "settlement_accounts_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_receipts" ADD CONSTRAINT "settlement_receipts_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "settlement_receipts_quote_ref_idx" ON "settlement_receipts" USING btree ("quote_ref");
--> statement-breakpoint
UPDATE "service_catalogue" SET "remote" = 'settlement', "route" = '/settlement' WHERE "code" = 'settlement';
