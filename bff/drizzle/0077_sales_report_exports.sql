-- Files prepared in the background. The row stays; the file and the request are cleared when it expires.
CREATE TABLE "sales"."report_exports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "report_id" uuid NOT NULL,
  "version_id" uuid NOT NULL,
  "language" text NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "request_enc" text,
  "data_enc" text,
  "row_count" integer,
  "capped" boolean DEFAULT false NOT NULL,
  "failure" text,
  "attempts" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  CONSTRAINT "sales_report_exports_version_fk" FOREIGN KEY ("report_id", "version_id")
    REFERENCES "sales"."report_versions"("report_id", "id"),
  CONSTRAINT "sales_report_exports_language_check" CHECK ("language" in ('en', 'hi')),
  CONSTRAINT "sales_report_exports_status_check"
    CHECK ("status" in ('queued', 'running', 'ready', 'failed', 'expired')),
  CONSTRAINT "sales_report_exports_failure_check"
    CHECK ("failure" is null or "failure" in ('too_large', 'not_allowed', 'error'))
);
--> statement-breakpoint
-- One open request per employee.
CREATE UNIQUE INDEX "sales_report_exports_open_idx" ON "sales"."report_exports" ("employee_id")
  WHERE "status" in ('queued', 'running');
--> statement-breakpoint
CREATE INDEX "sales_report_exports_employee_idx"
  ON "sales"."report_exports" ("employee_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX "sales_report_exports_work_idx" ON "sales"."report_exports" ("created_at")
  WHERE "status" in ('queued', 'running');
--> statement-breakpoint
CREATE INDEX "sales_report_exports_expiry_idx" ON "sales"."report_exports" ("expires_at")
  WHERE "status" = 'ready';
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT ON "sales"."report_exports" TO app;
    GRANT UPDATE ("status", "request_enc", "data_enc", "row_count", "capped", "failure", "attempts",
      "started_at", "finished_at", "expires_at") ON "sales"."report_exports" TO app;
  END IF;
END $$;
