CREATE TABLE "default_services" (
  "agent_type" text NOT NULL CHECK ("agent_type" IN ('agent', 'distributor')),
  "service_code" text NOT NULL CHECK ("service_code" IN ('recharge','bbps','bc','settlement','aeps','upi','pg','insurance','cms','network')),
  "enabled" boolean NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "default_services_pkey" PRIMARY KEY ("agent_type", "service_code")
);
--> statement-breakpoint
INSERT INTO "default_services" ("agent_type", "service_code", "enabled")
VALUES
  ('agent', 'bbps', true),
  ('agent', 'recharge', true),
  ('agent', 'network', true),
  ('distributor', 'bbps', true),
  ('distributor', 'recharge', true),
  ('distributor', 'network', true)
ON CONFLICT ("agent_type", "service_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
JOIN (
  VALUES
    ('system:admin', 'admin.default-services.read'),
    ('system:admin', 'admin.default-services.edit')
) AS p("resp_name", "permission")
  ON r."name" = p."resp_name"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON public.default_services TO app;
    GRANT INSERT ON public.entitlements TO app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.default_services TO admin_app;
  END IF;
END $$;
