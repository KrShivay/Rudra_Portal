CREATE TABLE "aeps_agent_ekyc" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"verified_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aeps_intents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"iin" text NOT NULL,
	"customer_mobile" text NOT NULL,
	"amount" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"otp_sent_at" timestamp with time zone,
	"otp_verified_at" timestamp with time zone,
	"otp_attempts" integer DEFAULT 0 NOT NULL,
	"used_by" uuid
);
--> statement-breakpoint
ALTER TABLE "dmt_quotes" ADD COLUMN "chunks" jsonb;--> statement-breakpoint
ALTER TABLE "dmt_senders" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "dmt_senders" ADD COLUMN "date_of_birth" date;--> statement-breakpoint
ALTER TABLE "dmt_senders" ADD COLUMN "pincode" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "aeps_kind" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "dmt_parent_id" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "dmt_chunk_index" integer;--> statement-breakpoint
ALTER TABLE "upi_collections" ADD COLUMN "kind" text DEFAULT 'cash_withdrawal' NOT NULL;--> statement-breakpoint
CREATE INDEX "transactions_dmt_parent_idx" ON "transactions" USING btree ("dmt_parent_id","dmt_chunk_index");
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'coresim_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.aeps_intents TO coresim_app;
    GRANT SELECT, INSERT ON public.aeps_agent_ekyc TO coresim_app;
  END IF;
END
$$;
