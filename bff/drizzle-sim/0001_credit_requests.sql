ALTER TABLE "transactions" ADD COLUMN "credit_account_ref" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "credit_utr" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "decided_by" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "decision_note" text;--> statement-breakpoint
CREATE INDEX "transactions_credit_utr_idx" ON "transactions" USING btree ("credit_account_ref","credit_utr") WHERE "transactions"."service" = 'credit';--> statement-breakpoint
CREATE INDEX "transactions_service_updated_id_idx" ON "transactions" USING btree ("service","updated_at","id");