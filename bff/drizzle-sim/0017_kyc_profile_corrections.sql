ALTER TABLE "kyc_reviews" ADD COLUMN "correction" jsonb;--> statement-breakpoint
CREATE INDEX "kyc_reviews_agent_submitted_idx" ON "kyc_reviews" USING btree ("agent_id","submitted_at" DESC NULLS LAST,"review_id" DESC NULLS LAST);
