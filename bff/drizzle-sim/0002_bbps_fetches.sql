CREATE TABLE "bbps_fetches" (
	"ref" text PRIMARY KEY NOT NULL,
	"request_hash" text NOT NULL,
	"bill" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "bbps_fetches_expiry_idx" ON "bbps_fetches" USING btree ("expires_at");