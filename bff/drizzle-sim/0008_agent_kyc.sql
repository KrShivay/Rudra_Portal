CREATE TABLE "agent_kyc" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"verified_at" timestamp with time zone,
	"rekyc_due_at" timestamp with time zone,
	"reason_code" text,
	"reason_message" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_kyc_sessions" (
	"ref" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"aadhaar_masked" text NOT NULL,
	"outcome" text NOT NULL,
	"step" text NOT NULL,
	"sends" integer DEFAULT 1 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_kyc_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"name" text NOT NULL,
	"mobile_masked" text NOT NULL,
	"status" text NOT NULL,
	"reason_code" text,
	"reason_message" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "partner_kyc_items_agent_idx" ON "partner_kyc_items" USING btree ("agent_id","updated_at","id");