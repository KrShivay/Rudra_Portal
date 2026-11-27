CREATE TABLE "kyc_review_changes" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"event" jsonb NOT NULL
);
