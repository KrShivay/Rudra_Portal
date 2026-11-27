CREATE TABLE "kyc_review_writes" (
	"review_id" text NOT NULL,
	"client_ref" uuid NOT NULL,
	"actor_ref" text NOT NULL,
	"action" text NOT NULL,
	"request_hash" text NOT NULL,
	"response" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kyc_review_writes_review_id_client_ref_pk" PRIMARY KEY("review_id","client_ref")
);
--> statement-breakpoint
CREATE TABLE "kyc_reviews" (
	"review_id" text PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"agent_mobile" text NOT NULL,
	"agent_name" text NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"captured" jsonb NOT NULL,
	"documents" jsonb NOT NULL,
	"files" jsonb NOT NULL,
	"decision" jsonb
);
--> statement-breakpoint
ALTER TABLE "kyc_review_writes" ADD CONSTRAINT "kyc_review_writes_review_id_kyc_reviews_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."kyc_reviews"("review_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kyc_reviews_open_agent_idx" ON "kyc_reviews" USING btree ("agent_id") WHERE "kyc_reviews"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "kyc_reviews_submitted_idx" ON "kyc_reviews" USING btree ("submitted_at","review_id");--> statement-breakpoint
CREATE INDEX "kyc_reviews_status_submitted_idx" ON "kyc_reviews" USING btree ("status","submitted_at","review_id");--> statement-breakpoint
CREATE INDEX "kyc_reviews_mobile_submitted_idx" ON "kyc_reviews" USING btree ("agent_mobile","submitted_at","review_id");