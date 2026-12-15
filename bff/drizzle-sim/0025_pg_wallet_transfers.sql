CREATE TABLE "pg_imps_access" (
	"agent_id" uuid NOT NULL,
	"service" text NOT NULL,
	"mobile" text NOT NULL,
	CONSTRAINT "pg_imps_access_agent_id_service_mobile_pk" PRIMARY KEY("agent_id","service","mobile")
);
--> statement-breakpoint
CREATE TABLE "pg_imps_beneficiaries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"service" text NOT NULL,
	"mobile" text NOT NULL,
	"details" jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pg_imps_otps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"service" text NOT NULL,
	"mobile" text NOT NULL,
	"purpose" text NOT NULL,
	"merchant" boolean NOT NULL,
	"intent_hash" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pg_imps_senders" (
	"service" text NOT NULL,
	"mobile" text NOT NULL,
	"name" text NOT NULL,
	"profile" jsonb NOT NULL,
	CONSTRAINT "pg_imps_senders_service_mobile_pk" PRIMARY KEY("service","mobile"),
	CONSTRAINT "pg_imps_senders_service_check" CHECK ("pg_imps_senders"."service" in ('SENDER_TRANSFER','VENDOR_TRANSFER'))
);
--> statement-breakpoint
CREATE TABLE "pg_imps_verifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"service" text NOT NULL,
	"mobile" text NOT NULL,
	"details" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"beneficiary_id" uuid
);
--> statement-breakpoint
CREATE TABLE "pg_top_ups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"checkout_token" uuid NOT NULL,
	"return_url" text NOT NULL,
	"amount" bigint NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "pg_top_ups_checkout_token_unique" UNIQUE("checkout_token"),
	CONSTRAINT "pg_top_ups_status_check" CHECK ("pg_top_ups"."status" in ('pending','success','failed','expired')),
	CONSTRAINT "pg_top_ups_amount_check" CHECK ("pg_top_ups"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "pg_transfer_writes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"client_ref" uuid NOT NULL,
	"operation" text NOT NULL,
	"request_hash" text NOT NULL,
	"receipt" jsonb NOT NULL,
	"counterparty_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "credit_wallet" text DEFAULT 'main' NOT NULL;--> statement-breakpoint
ALTER TABLE "pg_imps_verifications" ADD CONSTRAINT "pg_imps_verifications_beneficiary_id_pg_imps_beneficiaries_id_fk" FOREIGN KEY ("beneficiary_id") REFERENCES "public"."pg_imps_beneficiaries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pg_imps_beneficiaries_sender_idx" ON "pg_imps_beneficiaries" USING btree ("agent_id","service","mobile") WHERE "pg_imps_beneficiaries"."active";--> statement-breakpoint
CREATE INDEX "pg_imps_otps_sender_idx" ON "pg_imps_otps" USING btree ("agent_id","service","mobile","purpose","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "pg_top_ups_history_idx" ON "pg_top_ups" USING btree ("agent_id","completed_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "pg_top_ups"."status"='success';--> statement-breakpoint
CREATE UNIQUE INDEX "pg_transfer_writes_ref_idx" ON "pg_transfer_writes" USING btree ("agent_id","client_ref");--> statement-breakpoint
CREATE INDEX "pg_transfer_writes_history_idx" ON "pg_transfer_writes" USING btree ("agent_id","operation","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "pg_transfer_writes_counterparty_idx" ON "pg_transfer_writes" USING btree ("counterparty_id","operation","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "pg_transfer_writes_imps_limit_idx" ON "pg_transfer_writes" USING btree (("receipt"->>'service'),("receipt"->>'mobile'),"created_at") WHERE "pg_transfer_writes"."operation"='createPgImpsTransfer' and "pg_transfer_writes"."receipt"->>'status'='success';