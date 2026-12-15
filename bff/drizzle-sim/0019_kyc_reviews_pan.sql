ALTER TABLE "kyc_reviews" ADD COLUMN "agent_pan" text;--> statement-breakpoint
CREATE INDEX "kyc_reviews_pan_submitted_idx" ON "kyc_reviews" USING btree ("agent_pan","submitted_at","review_id");