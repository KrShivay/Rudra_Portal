CREATE TABLE "dmt_beneficiaries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sender_mobile" text NOT NULL,
	"name" text NOT NULL,
	"bank_name" text NOT NULL,
	"ifsc" text NOT NULL,
	"account_masked" text NOT NULL,
	"account_hash" text NOT NULL,
	"verified_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dmt_otp_requests" (
	"ref" text PRIMARY KEY NOT NULL,
	"mobile" text NOT NULL,
	"purpose" text NOT NULL,
	"aadhaar_masked" text,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dmt_quotes" (
	"ref" text PRIMARY KEY NOT NULL,
	"sender_mobile" text NOT NULL,
	"kind" text NOT NULL,
	"mode" text,
	"amount" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_by" uuid
);
--> statement-breakpoint
CREATE TABLE "dmt_senders" (
	"mobile" text PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"kyc" text DEFAULT 'none' NOT NULL,
	"aadhaar_masked" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dmt_transfers" (
	"transaction_id" text PRIMARY KEY NOT NULL,
	"sender_mobile" text NOT NULL,
	"beneficiary_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"verified_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dmt_beneficiaries" ADD CONSTRAINT "dmt_beneficiaries_sender_mobile_dmt_senders_mobile_fk" FOREIGN KEY ("sender_mobile") REFERENCES "public"."dmt_senders"("mobile") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dmt_otp_requests" ADD CONSTRAINT "dmt_otp_requests_mobile_dmt_senders_mobile_fk" FOREIGN KEY ("mobile") REFERENCES "public"."dmt_senders"("mobile") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dmt_transfers" ADD CONSTRAINT "dmt_transfers_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dmt_beneficiaries_account_idx" ON "dmt_beneficiaries" USING btree ("sender_mobile","ifsc","account_hash");--> statement-breakpoint
CREATE INDEX "dmt_otp_requests_expiry_idx" ON "dmt_otp_requests" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "dmt_quotes_expiry_idx" ON "dmt_quotes" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "dmt_transfers_sender_idx" ON "dmt_transfers" USING btree ("sender_mobile","created_at");