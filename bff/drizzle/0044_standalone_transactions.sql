CREATE TABLE "standalone_transactions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"service" text NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"core_id" text,
	"status" text NOT NULL,
	"reason_code" text,
	"deadline_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"next_check_at" timestamp with time zone,
	"check_attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "standalone_transactions_service_check" CHECK ("standalone_transactions"."service" in ('cms','insurance','pg','upi','network')),
	CONSTRAINT "standalone_transactions_status_check" CHECK ("standalone_transactions"."status" in ('unconfirmed','pending','success','failed','expired','cancelled','late_refunded','late_credited'))
);
--> statement-breakpoint
ALTER TABLE "standalone_transactions" ADD CONSTRAINT "standalone_transactions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "standalone_transactions_agent_idem_idx" ON "standalone_transactions" USING btree ("agent_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "standalone_transactions_service_core_idx" ON "standalone_transactions" USING btree ("service","core_id") WHERE "standalone_transactions"."core_id" is not null;--> statement-breakpoint
CREATE INDEX "standalone_transactions_pending_check_idx" ON "standalone_transactions" USING btree ("next_check_at") WHERE "standalone_transactions"."status" in ('unconfirmed','pending');--> statement-breakpoint
CREATE INDEX "standalone_transactions_agent_created_idx" ON "standalone_transactions" USING btree ("agent_id","created_at" DESC NULLS LAST);