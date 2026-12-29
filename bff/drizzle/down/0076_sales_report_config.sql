-- Role mappings stay, as in the other down files of this module.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_app') THEN
    REVOKE ALL ON "sales"."report_definitions", "sales"."report_versions" FROM admin_app;
  END IF;
END $$;
