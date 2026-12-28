CREATE TABLE "pg_bill_fetches" (
	"ref" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"biller_id" text NOT NULL,
	"binding_hash" text NOT NULL,
	"bill" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "pg_bill_fetches_expiry_idx" ON "pg_bill_fetches" USING btree ("expires_at");
