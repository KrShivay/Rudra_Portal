DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    REVOKE SELECT ON
      "admin"."backoffice_roles",
      "admin"."backoffice_role_responsibilities",
      "admin"."backoffice_responsibilities",
      "admin"."backoffice_responsibility_permissions"
      FROM app;
  END IF;
END $$;
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."refresh_tokens";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."sessions";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."devices";
