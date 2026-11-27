CREATE TABLE "aeps_receipts" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"iin" varchar(6) NOT NULL,
	"bank_name" text,
	"customer_mobile_enc" text NOT NULL,
	"agent_auth_required" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_amount_check";--> statement-breakpoint
ALTER TABLE "aeps_receipts" ADD CONSTRAINT "aeps_receipts_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_amount_check" CHECK ("transactions"."amount" > 0 or ("transactions"."service" = 'aeps' and "transactions"."amount" = 0));
--> statement-breakpoint
UPDATE "service_catalogue" SET "remote" = 'aeps', "route" = '/aeps' WHERE "code" = 'aeps';
