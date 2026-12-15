CREATE TABLE "bbps_quotes" (
	"ref" uuid PRIMARY KEY NOT NULL,
	"request_hash" text NOT NULL,
	"quote" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "bbps_quotes_expiry_idx" ON "bbps_quotes" USING btree ("expires_at");