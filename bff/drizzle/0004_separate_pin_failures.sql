ALTER TABLE "agent_credentials" ADD COLUMN "pin_failed_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD COLUMN "pin_locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "credentials_pin_failed_check" CHECK ("agent_credentials"."pin_failed_count" >= 0);
--> statement-breakpoint
-- Historical failures mixed password/PIN evidence. Preserve it in both counters
-- for agents with a PIN; a completed login may clear only password evidence.
UPDATE agent_credentials SET pin_failed_count = failed_count, pin_locked_until = locked_until
WHERE pin_hash IS NOT NULL;
