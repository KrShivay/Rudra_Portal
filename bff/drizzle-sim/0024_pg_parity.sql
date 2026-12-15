CREATE TABLE "pg_bank_verifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"customer_id" uuid,
	"account_id" uuid,
	"details" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pg_customer_otps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"customer_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"intent_hash" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pg_customers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"mobile" text NOT NULL,
	"name" text,
	"email" text,
	"mobile_verified_at" timestamp with time zone,
	"kyc_verified_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pg_kyc_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"customer_id" uuid NOT NULL,
	"return_url" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pg_settlements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"client_ref" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"receipt" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pg_wallets" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"balance" bigint NOT NULL,
	CONSTRAINT "pg_wallet_balance_check" CHECK ("pg_wallets"."balance" >= 0)
);
--> statement-breakpoint
ALTER TABLE "pg_accounts" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "pg_accounts" ADD COLUMN "account_number" text;--> statement-breakpoint
ALTER TABLE "pg_accounts" ADD COLUMN "bank_name" text;--> statement-breakpoint
ALTER TABLE "pg_accounts" ADD COLUMN "account_type" text;--> statement-breakpoint
ALTER TABLE "pg_payments" ADD COLUMN "destination" jsonb;--> statement-breakpoint
ALTER TABLE "pg_payments" ADD COLUMN "mode" text;--> statement-breakpoint
ALTER TABLE "pg_payments" ADD COLUMN "customer_mobile" text;--> statement-breakpoint
ALTER TABLE "pg_bank_verifications" ADD CONSTRAINT "pg_bank_verifications_customer_id_pg_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."pg_customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pg_bank_verifications" ADD CONSTRAINT "pg_bank_verifications_account_id_pg_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."pg_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pg_customer_otps" ADD CONSTRAINT "pg_customer_otps_customer_id_pg_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."pg_customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pg_kyc_sessions" ADD CONSTRAINT "pg_kyc_sessions_customer_id_pg_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."pg_customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pg_customer_otps_recent_idx" ON "pg_customer_otps" USING btree ("customer_id","purpose","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pg_customers_agent_mobile_idx" ON "pg_customers" USING btree ("agent_id","mobile");--> statement-breakpoint
CREATE INDEX "pg_kyc_sessions_customer_idx" ON "pg_kyc_sessions" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pg_settlements_agent_ref_idx" ON "pg_settlements" USING btree ("agent_id","client_ref");--> statement-breakpoint
CREATE INDEX "pg_settlements_agent_created_idx" ON "pg_settlements" USING btree ("agent_id","created_at","id");--> statement-breakpoint
ALTER TABLE "pg_accounts" ADD CONSTRAINT "pg_accounts_customer_id_pg_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."pg_customers"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
UPDATE "pg_payments" p SET "destination" = jsonb_build_object(
  'accountNumber', NULL, 'holderName', a.holder_name, 'bankName', NULL,
  'ifsc', a.ifsc, 'accountType', NULL
)
FROM "pg_accounts" a WHERE p.account_id = a.id AND p.agent_id = a.agent_id;
