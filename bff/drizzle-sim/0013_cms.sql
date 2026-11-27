CREATE TABLE "cms_fetches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"biller_id" text NOT NULL,
	"reference" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cms_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"client_ref" uuid NOT NULL,
	"fetch_ref" uuid NOT NULL,
	"biller_id" text NOT NULL,
	"reference" text NOT NULL,
	"amount" bigint NOT NULL,
	"biller_name" text NOT NULL,
	"fee" bigint NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"resolves_at" timestamp with time zone,
	CONSTRAINT "cms_payments_status_check" CHECK ("cms_payments"."status" in ('pending','success','failed'))
);
--> statement-breakpoint
CREATE INDEX "cms_fetches_agent_expiry_idx" ON "cms_fetches" USING btree ("agent_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cms_payments_ref_idx" ON "cms_payments" USING btree ("client_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "cms_payments_fetch_idx" ON "cms_payments" USING btree ("fetch_ref");--> statement-breakpoint
CREATE INDEX "cms_payments_unsettled_or_success_idx" ON "cms_payments" USING btree ("biller_id","reference") WHERE "cms_payments"."status" in ('pending','success');--> statement-breakpoint
CREATE INDEX "cms_payments_agent_created_idx" ON "cms_payments" USING btree ("agent_id","created_at","id");--> statement-breakpoint
CREATE INDEX "cms_payments_pending_idx" ON "cms_payments" USING btree ("resolves_at") WHERE "cms_payments"."status" = 'pending';