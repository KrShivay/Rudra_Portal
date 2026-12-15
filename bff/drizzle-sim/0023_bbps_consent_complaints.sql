CREATE TABLE "bbps_complaints" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"complaint_ref" text NOT NULL,
	"transaction_id" uuid NOT NULL,
	"disposition" text NOT NULL,
	"description" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolution" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bbps_consents" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"accepted_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "bbps_complaints_agent_created_idx" ON "bbps_complaints" USING btree ("agent_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "bbps_complaints_txn_idx" ON "bbps_complaints" USING btree ("agent_id","transaction_id");