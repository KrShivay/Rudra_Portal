CREATE TABLE "credit_edits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"slip_id" uuid NOT NULL,
	"previous_slip_id" uuid,
	"previous" jsonb NOT NULL,
	"deposit_date" date NOT NULL,
	"utr" text,
	"branch" text NOT NULL,
	"branch_code" text NOT NULL,
	"remarks" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "credit_edits_status_check" CHECK ("credit_edits"."status" in ('queued','applied','rejected'))
);
--> statement-breakpoint
CREATE TABLE "settlement_slips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"data_enc" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settlement_slips_type_check" CHECK ("settlement_slips"."content_type" in ('image/png','image/jpeg','application/pdf')),
	CONSTRAINT "settlement_slips_size_check" CHECK ("settlement_slips"."size" between 1 and 1048576)
);
--> statement-breakpoint
ALTER TABLE "credit_requests" DROP CONSTRAINT "credit_requests_branch_check";
--> statement-breakpoint
ALTER TABLE "credit_requests" ADD COLUMN "branch_code" text;
--> statement-breakpoint
ALTER TABLE "credit_slips" ADD COLUMN "expired_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD COLUMN "slip_id" uuid;
--> statement-breakpoint
ALTER TABLE "credit_edits" ADD CONSTRAINT "credit_edits_request_id_credit_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."credit_requests"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "credit_edits" ADD CONSTRAINT "credit_edits_slip_id_credit_slips_id_fk" FOREIGN KEY ("slip_id") REFERENCES "public"."credit_slips"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "credit_edits" ADD CONSTRAINT "credit_edits_previous_slip_id_credit_slips_id_fk" FOREIGN KEY ("previous_slip_id") REFERENCES "public"."credit_slips"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "settlement_slips" ADD CONSTRAINT "settlement_slips_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "credit_edits_queued_request_idx" ON "credit_edits" USING btree ("request_id") WHERE "credit_edits"."status" = 'queued';
--> statement-breakpoint
CREATE INDEX "credit_edits_slip_idx" ON "credit_edits" USING btree ("slip_id");
--> statement-breakpoint
CREATE INDEX "credit_edits_previous_slip_idx" ON "credit_edits" USING btree ("previous_slip_id");
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD CONSTRAINT "settlement_accounts_slip_id_settlement_slips_id_fk" FOREIGN KEY ("slip_id") REFERENCES "public"."settlement_slips"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "settlement_accounts" ADD CONSTRAINT "settlement_accounts_slip_id_unique" UNIQUE("slip_id");
--> statement-breakpoint
ALTER TABLE "credit_requests" ADD CONSTRAINT "credit_requests_branch_check" CHECK (char_length("credit_requests"."branch") <= 60);
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT ON public.settlement_slips, public.credit_edits TO app;
    GRANT UPDATE (status, error_code, processed_at) ON public.credit_edits TO app;
    GRANT UPDATE (expired_at) ON public.credit_slips TO app;
  END IF;
END $$;
