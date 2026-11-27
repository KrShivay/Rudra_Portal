CREATE TABLE "bbps_receipts" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"biller_name" text NOT NULL,
	"category" text NOT NULL,
	"params_masked" jsonb NOT NULL,
	"customer_name" text,
	"bill_number" text
);
--> statement-breakpoint
ALTER TABLE "bbps_receipts" ADD CONSTRAINT "bbps_receipts_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
UPDATE "service_catalogue" SET "remote" = 'bbps' WHERE "code" = 'bbps';
