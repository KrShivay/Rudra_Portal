CREATE TABLE "changes" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"transaction_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"transaction_id" text,
	"account" text NOT NULL,
	"direction" text NOT NULL,
	"amount" bigint NOT NULL,
	"balance_after" bigint,
	"narration" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_direction_check" CHECK ("ledger_entries"."direction" in ('credit', 'debit')),
	CONSTRAINT "ledger_amount_check" CHECK ("ledger_entries"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "scenario_rules" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"agent_id" uuid,
	"service" text,
	"scenario" text NOT NULL,
	"remaining" integer,
	"pending_ms" integer NOT NULL,
	"latency_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" text PRIMARY KEY NOT NULL,
	"client_ref" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"service" text NOT NULL,
	"amount" bigint NOT NULL,
	"request_hash" text NOT NULL,
	"state" text NOT NULL,
	"reason_code" text,
	"reason_message" text,
	"partner_ref" text,
	"result" jsonb,
	"deadline" timestamp with time zone NOT NULL,
	"scenario" text NOT NULL,
	"resolve_at" timestamp with time zone,
	"reverse_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"reversed_at" timestamp with time zone,
	CONSTRAINT "transactions_client_ref_unique" UNIQUE("client_ref"),
	CONSTRAINT "transaction_state_check" CHECK ("transactions"."state" in ('pending', 'success', 'failed', 'reversed')),
	CONSTRAINT "transaction_amount_check" CHECK ("transactions"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"balance" bigint NOT NULL,
	"held" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_balance_check" CHECK ("wallets"."balance" >= 0 and "wallets"."held" >= 0 and "wallets"."held" <= "wallets"."balance")
);
--> statement-breakpoint
ALTER TABLE "changes" ADD CONSTRAINT "changes_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_agent_id_wallets_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."wallets"("agent_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_account_at_id_idx" ON "ledger_entries" USING btree ("account","at","id");--> statement-breakpoint
CREATE INDEX "ledger_transaction_idx" ON "ledger_entries" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "scenario_rules_match_idx" ON "scenario_rules" USING btree ("agent_id","service","id");--> statement-breakpoint
CREATE INDEX "transactions_resolve_idx" ON "transactions" USING btree ("resolve_at");--> statement-breakpoint
CREATE INDEX "transactions_reverse_idx" ON "transactions" USING btree ("reverse_at");