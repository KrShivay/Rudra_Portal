CREATE TABLE "agent_identity_proofs" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"pan_hmac" text,
	"dob_hmac" text,
	"pepper_version" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "pin_failed_day" date;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "pin_locked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "tpin_hash" text;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "tpin_failed_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "tpin_failed_day" date;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "tpin_locked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "tpin_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "tpin_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "money_blocked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "must_change" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_identity_proofs" ADD CONSTRAINT "agent_identity_proofs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "credentials_tpin_failed_check" CHECK ("agent_credentials"."tpin_failed_count" >= 0);--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "credentials_tpin_enabled_check" CHECK ("agent_credentials"."tpin_enabled");