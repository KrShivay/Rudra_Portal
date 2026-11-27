CREATE TABLE "credit_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bank_name" text NOT NULL,
	"account_last4" text NOT NULL,
	"ifsc" text NOT NULL,
	"account_ref" text NOT NULL,
	"modes" text[] NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_accounts_account_ref_unique" UNIQUE("account_ref"),
	CONSTRAINT "credit_accounts_bank_name_check" CHECK (char_length("credit_accounts"."bank_name") <= 80),
	CONSTRAINT "credit_accounts_last4_check" CHECK ("credit_accounts"."account_last4" ~ '^[0-9]{4}$'),
	CONSTRAINT "credit_accounts_ifsc_check" CHECK ("credit_accounts"."ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
	CONSTRAINT "credit_accounts_ref_check" CHECK ("credit_accounts"."account_ref" ~ '^[A-Za-z0-9_-]{1,64}$'),
	CONSTRAINT "credit_accounts_modes_check" CHECK (cardinality("credit_accounts"."modes") > 0 and "credit_accounts"."modes" <@ array['neft','rtgs','imps','cash']::text[])
);
--> statement-breakpoint
CREATE TABLE "credit_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"decision" text NOT NULL,
	"reason_code" text,
	"note" text,
	"decided_by" uuid NOT NULL,
	"actor" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "credit_decisions_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "credit_decisions_actor_check" CHECK (("credit_decisions"."actor" = 'agent' and "credit_decisions"."decision" = 'cancel') or ("credit_decisions"."actor" = 'admin' and "credit_decisions"."decision" in ('approve','reject'))),
	CONSTRAINT "credit_decisions_reason_check" CHECK (("credit_decisions"."decision" = 'reject' and "credit_decisions"."reason_code" is not null and "credit_decisions"."reason_code" in ('UTR_NOT_FOUND','AMOUNT_MISMATCH','DUPLICATE_UTR')) or ("credit_decisions"."decision" <> 'reject' and "credit_decisions"."reason_code" is null)),
	CONSTRAINT "credit_decisions_note_check" CHECK (char_length("credit_decisions"."note") <= 200),
	CONSTRAINT "credit_decisions_status_check" CHECK ("credit_decisions"."status" in ('queued','applied','conflict')),
	CONSTRAINT "credit_decisions_attempts_check" CHECK ("credit_decisions"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "credit_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"amount" bigint NOT NULL,
	"utr" text,
	"deposit_date" date NOT NULL,
	"branch" text,
	"remarks" text,
	"slip_id" uuid,
	"state" text DEFAULT 'pending' NOT NULL,
	"reason_code" text,
	"core_id" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "credit_requests_slip_id_unique" UNIQUE("slip_id"),
	CONSTRAINT "credit_requests_mode_check" CHECK ("credit_requests"."mode" in ('neft','rtgs','imps','cash')),
	CONSTRAINT "credit_requests_amount_check" CHECK ("credit_requests"."amount" > 0),
	CONSTRAINT "credit_requests_utr_check" CHECK (("credit_requests"."utr" is null and "credit_requests"."mode" = 'cash') or ("credit_requests"."utr" is not null and "credit_requests"."utr" ~ '^[A-Z0-9]{6,22}$')),
	CONSTRAINT "credit_requests_branch_check" CHECK ("credit_requests"."branch" is null or ("credit_requests"."mode" = 'cash' and char_length("credit_requests"."branch") <= 60)),
	CONSTRAINT "credit_requests_remarks_check" CHECK (char_length("credit_requests"."remarks") <= 140),
	CONSTRAINT "credit_requests_state_check" CHECK ("credit_requests"."state" in ('pending','success','failed'))
);
--> statement-breakpoint
CREATE TABLE "credit_slips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_slips_content_type_check" CHECK ("credit_slips"."content_type" in ('image/png','image/jpeg','application/pdf')),
	CONSTRAINT "credit_slips_size_check" CHECK ("credit_slips"."size" between 1 and 1048576 and "credit_slips"."size" = octet_length("credit_slips"."data"))
);
--> statement-breakpoint
ALTER TABLE "credit_decisions" ADD CONSTRAINT "credit_decisions_request_id_credit_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."credit_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_requests" ADD CONSTRAINT "credit_requests_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_requests" ADD CONSTRAINT "credit_requests_account_id_credit_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."credit_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_requests" ADD CONSTRAINT "credit_requests_slip_id_credit_slips_id_fk" FOREIGN KEY ("slip_id") REFERENCES "public"."credit_slips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_slips" ADD CONSTRAINT "credit_slips_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credit_decisions_queued_idx" ON "credit_decisions" USING btree ("created_at","id") WHERE "credit_decisions"."status" = 'queued';--> statement-breakpoint
CREATE UNIQUE INDEX "credit_requests_account_utr_idx" ON "credit_requests" USING btree ("account_id","utr") WHERE "credit_requests"."utr" is not null and "credit_requests"."state" in ('pending','success');--> statement-breakpoint
CREATE INDEX "credit_requests_agent_created_idx" ON "credit_requests" USING btree ("agent_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "credit_requests_unknown_idx" ON "credit_requests" USING btree ("updated_at") WHERE "credit_requests"."state" = 'pending' and "credit_requests"."core_id" is null;--> statement-breakpoint
CREATE INDEX "credit_slips_created_idx" ON "credit_slips" USING btree ("created_at");