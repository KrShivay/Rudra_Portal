-- Carry a live PIN lock into the support-only lock before the old column goes away.
UPDATE "agent_credentials" SET "pin_locked_at" = now() WHERE "pin_locked_until" > now();--> statement-breakpoint
DROP TABLE "agent_2fa" CASCADE;--> statement-breakpoint
ALTER TABLE "agent_credentials" DROP COLUMN "pin_locked_until";--> statement-breakpoint
ALTER TABLE "agents" DROP COLUMN "two_factor_required";