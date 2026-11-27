CREATE TABLE "dmt_beneficiary_accounts" (
	"beneficiary_id" uuid PRIMARY KEY NOT NULL,
	"account_number_enc" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dmt_receipts" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"sender_mobile_enc" text NOT NULL,
	"beneficiary_name" text NOT NULL,
	"bank_name" text NOT NULL,
	"account_number_enc" text NOT NULL,
	"ifsc" text NOT NULL,
	"mode" text,
	"fee" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bbps_receipts" ADD COLUMN "params_enc" text;--> statement-breakpoint
ALTER TABLE "recharge_receipts" ADD COLUMN "number_enc" text;--> statement-breakpoint
ALTER TABLE "dmt_receipts" ADD CONSTRAINT "dmt_receipts_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
UPDATE "service_catalogue" SET "remote" = 'dmt' WHERE "code" = 'bc';
