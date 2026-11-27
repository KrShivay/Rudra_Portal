CREATE TABLE "recharge_receipts" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"operator_name" text NOT NULL,
	"circle_name" text,
	"number_last4" varchar(4) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recharge_receipts" ADD CONSTRAINT "recharge_receipts_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
UPDATE "service_catalogue" SET "remote" = 'recharge' WHERE "code" = 'recharge';
