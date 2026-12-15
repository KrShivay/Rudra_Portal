ALTER TABLE "onboarding_bindings" ADD COLUMN "pan_hash" text;--> statement-breakpoint
ALTER TABLE "onboarding_bindings" ADD CONSTRAINT "onboarding_bindings_pan_hash_unique" UNIQUE("pan_hash");