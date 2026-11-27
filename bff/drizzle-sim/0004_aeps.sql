CREATE TABLE "aeps_agent_auth" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"valid_until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transaction_amount_check";--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transaction_amount_check" CHECK ("transactions"."amount" > 0 or ("transactions"."service" = 'aeps' and "transactions"."amount" = 0));