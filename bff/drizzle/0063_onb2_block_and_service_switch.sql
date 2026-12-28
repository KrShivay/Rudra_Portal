INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
JOIN (
  VALUES
    ('system:admin', 'admin.agents.status.manage'),
    ('system:admin', 'admin.services.read'),
    ('system:admin', 'admin.services.manage')
) AS p("resp_name", "permission")
  ON r."name" = p."resp_name"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    REVOKE DELETE ON public.entitlements FROM admin_app;
    GRANT UPDATE (enabled, updated_at) ON public.service_catalogue TO admin_app;
    GRANT SELECT (agent_id, device_id, status) ON public.app_refresh_tokens TO admin_app;
  END IF;
END $$;
