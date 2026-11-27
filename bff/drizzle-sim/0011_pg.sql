CREATE TABLE "pg_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"holder_name" text NOT NULL,
	"last4" text NOT NULL,
	"ifsc" text NOT NULL,
	"status" text NOT NULL,
	"otp_expires_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "pg_accounts_status_check" CHECK ("pg_accounts"."status" in ('pending','active','inactive'))
);
--> statement-breakpoint
CREATE TABLE "pg_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"client_ref" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"checkout_token" uuid NOT NULL,
	"account_id" uuid,
	"account_last4" text,
	"quote" jsonb NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"provider_ref" text,
	"return_url" text NOT NULL,
	"paid_at" timestamp with time zone,
	"resolves_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "pg_payments_status_check" CHECK ("pg_payments"."status" in ('pending','success','failed','expired'))
);
--> statement-breakpoint
ALTER TABLE "pg_payments" ADD CONSTRAINT "pg_payments_account_id_pg_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."pg_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pg_accounts_agent_fingerprint_idx" ON "pg_accounts" USING btree ("agent_id","fingerprint");--> statement-breakpoint
CREATE UNIQUE INDEX "pg_payments_agent_ref_idx" ON "pg_payments" USING btree ("agent_id","client_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "pg_payments_checkout_token_idx" ON "pg_payments" USING btree ("checkout_token");--> statement-breakpoint
CREATE INDEX "pg_payments_agent_created_idx" ON "pg_payments" USING btree ("agent_id","created_at","id");