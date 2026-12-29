INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
CROSS JOIN (
  VALUES ('admin.report-config.read'), ('admin.report-config.manage')
) AS p("permission")
WHERE r."name" = 'system:admin'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Saved versions are never changed; publishing and archiving only update the definition.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT, INSERT ON "sales"."report_definitions", "sales"."report_versions" TO admin_app;
    GRANT UPDATE ("status", "published_version_id", "version", "updated_at")
      ON "sales"."report_definitions" TO admin_app;
  END IF;
END $$;
