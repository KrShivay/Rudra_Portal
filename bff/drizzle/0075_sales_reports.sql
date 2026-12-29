CREATE TABLE "sales"."report_definitions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "published_version_id" uuid,
  "version" integer DEFAULT 1 NOT NULL,
  "created_by" uuid REFERENCES "admin"."backoffice_users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_report_definitions_status_check" CHECK ("status" in ('active', 'archived'))
);
--> statement-breakpoint
-- A version never changes after it is saved; publishing only moves the pointer above.
CREATE TABLE "sales"."report_versions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "report_id" uuid NOT NULL REFERENCES "sales"."report_definitions"("id"),
  "version_no" integer NOT NULL,
  "name_en" text NOT NULL,
  "name_hi" text NOT NULL,
  "group_en" text NOT NULL,
  "group_hi" text NOT NULL,
  "sort" integer DEFAULT 0 NOT NULL,
  "role_ids" uuid[] DEFAULT '{}' NOT NULL,
  "config" jsonb NOT NULL,
  "created_by" uuid REFERENCES "admin"."backoffice_users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_report_versions_no_check" CHECK ("version_no" > 0),
  CONSTRAINT "sales_report_versions_report_id_key" UNIQUE ("report_id", "id"),
  CONSTRAINT "sales_report_versions_report_no_key" UNIQUE ("report_id", "version_no")
);
--> statement-breakpoint
ALTER TABLE "sales"."report_definitions"
  ADD CONSTRAINT "sales_report_definitions_published_fk"
  FOREIGN KEY ("id", "published_version_id") REFERENCES "sales"."report_versions"("report_id", "id");
--> statement-breakpoint
INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT "id", 'sales.reports.read'
FROM "admin"."backoffice_responsibilities"
WHERE "name" IN ('system:sales_executive', 'system:sales_manager')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON "sales"."report_definitions", "sales"."report_versions" TO app;
  END IF;
END $$;
