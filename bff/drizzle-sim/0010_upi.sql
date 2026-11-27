CREATE TABLE "upi_collections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"client_ref" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"customer_mobile" text NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"commission" bigint NOT NULL,
	"status" text NOT NULL,
	"scenario" text NOT NULL,
	"pay_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"qr_payload" text NOT NULL,
	"utr" text,
	"reason_code" text,
	"reason_message" text,
	"wallet_credit" bigint,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "upi_collections_status_check" CHECK ("upi_collections"."status" in ('pending','success','failed','expired','cancelled','late_refunded','late_credited'))
);
--> statement-breakpoint
CREATE TABLE "upi_scenarios" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"scenario" text NOT NULL,
	"pay_seconds" integer NOT NULL,
	"validity_seconds" integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX "upi_collections_client_ref_idx" ON "upi_collections" USING btree ("client_ref");--> statement-breakpoint
CREATE INDEX "upi_collections_agent_created_idx" ON "upi_collections" USING btree ("agent_id","created_at","id");--> statement-breakpoint
CREATE INDEX "upi_collections_due_idx" ON "upi_collections" USING btree ("status","pay_at","expires_at");