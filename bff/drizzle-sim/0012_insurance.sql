CREATE TABLE "lic_fetches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"policy_number" text NOT NULL,
	"amount" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lic_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"client_ref" uuid NOT NULL,
	"fetch_ref" uuid NOT NULL,
	"policy_number" text NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"resolves_at" timestamp with time zone,
	CONSTRAINT "lic_payments_status_check" CHECK ("lic_payments"."status" in ('pending','success','failed'))
);
--> statement-breakpoint
CREATE INDEX "lic_fetches_agent_expiry_idx" ON "lic_fetches" USING btree ("agent_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "lic_payments_ref_idx" ON "lic_payments" USING btree ("client_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "lic_payments_unsettled_or_success_idx" ON "lic_payments" USING btree ("policy_number") WHERE "lic_payments"."status" in ('pending','success');--> statement-breakpoint
CREATE INDEX "lic_payments_agent_created_idx" ON "lic_payments" USING btree ("agent_id","created_at","id");--> statement-breakpoint
CREATE INDEX "lic_payments_pending_idx" ON "lic_payments" USING btree ("resolves_at") WHERE "lic_payments"."status" = 'pending';