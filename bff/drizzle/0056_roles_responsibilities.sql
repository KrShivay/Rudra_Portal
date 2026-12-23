CREATE TABLE "admin"."backoffice_responsibilities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "backoffice_responsibilities_status_check" CHECK ("admin"."backoffice_responsibilities"."status" in ('active','disabled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "backoffice_responsibilities_name_lower_idx" ON "admin"."backoffice_responsibilities" USING btree (lower("name"));
--> statement-breakpoint
CREATE TABLE "admin"."backoffice_responsibility_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"responsibility_id" uuid NOT NULL REFERENCES "admin"."backoffice_responsibilities"("id"),
	"permission" text NOT NULL,
	"scope" text[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "backoffice_resp_perm_unique_idx" ON "admin"."backoffice_responsibility_permissions" USING btree ("responsibility_id","permission");
--> statement-breakpoint
CREATE TABLE "admin"."backoffice_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portal" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "backoffice_roles_portal_check" CHECK ("admin"."backoffice_roles"."portal" in ('admin','kyc','support')),
	CONSTRAINT "backoffice_roles_status_check" CHECK ("admin"."backoffice_roles"."status" in ('active','disabled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "backoffice_roles_portal_name_lower_idx" ON "admin"."backoffice_roles" USING btree ("portal",lower("name"));
--> statement-breakpoint
CREATE TABLE "admin"."backoffice_role_responsibilities" (
	"role_id" uuid NOT NULL REFERENCES "admin"."backoffice_roles"("id"),
	"responsibility_id" uuid NOT NULL REFERENCES "admin"."backoffice_responsibilities"("id"),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "backoffice_role_responsibilities_pkey" PRIMARY KEY("role_id","responsibility_id")
);
--> statement-breakpoint
CREATE TABLE "admin"."backoffice_user_roles" (
	"user_id" uuid NOT NULL REFERENCES "admin"."backoffice_users"("id"),
	"role_id" uuid NOT NULL REFERENCES "admin"."backoffice_roles"("id"),
	"granted_by" uuid REFERENCES "admin"."backoffice_users"("id"),
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"revoked_by" uuid REFERENCES "admin"."backoffice_users"("id"),
	"revoked_at" timestamp with time zone,
	CONSTRAINT "backoffice_user_roles_pkey" PRIMARY KEY("user_id","role_id"),
	CONSTRAINT "backoffice_user_roles_status_check" CHECK ("admin"."backoffice_user_roles"."status" in ('active','revoked'))
);
--> statement-breakpoint
-- Seed the 6 system responsibilities
INSERT INTO "admin"."backoffice_responsibilities" ("name", "description", "is_system", "status") VALUES
  ('system:admin', 'System responsibility for admin', true, 'active'),
  ('system:manager', 'System responsibility for manager', true, 'active'),
  ('system:officer', 'System responsibility for officer', true, 'active'),
  ('system:support', 'System responsibility for support', true, 'active'),
  ('system:kyc_officer', 'System responsibility for kyc_officer', true, 'active'),
  ('system:kyc_manager', 'System responsibility for kyc_manager', true, 'active')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Seed system responsibility permissions matching current fixed roles
INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission", "scope")
SELECT r.id, p.permission, NULL
FROM "admin"."backoffice_responsibilities" r
JOIN (VALUES
  ('system:admin', 'admin.auth-settings.read'),
  ('system:admin', 'admin.auth-settings.edit'),
  ('system:admin', 'admin.security-settings.read'),
  ('system:admin', 'admin.security-settings.edit'),
  ('system:admin', 'admin.users.read'),
  ('system:admin', 'admin.users.manage'),
  ('system:admin', 'admin.credit-accounts.manage'),
  ('system:admin', 'admin.agents.read'),
  ('system:admin', 'admin.agents.integrity-exemption.manage'),
  ('system:admin', 'admin.downloads.manage'),
  ('system:admin', 'admin.onboarding-config.read'),
  ('system:admin', 'admin.onboarding-config.edit'),
  ('system:admin', 'admin.onboarding-config.publish'),
  ('system:admin', 'admin.sdk-config.read'),
  ('system:admin', 'admin.sdk-config.edit'),
  ('system:admin', 'admin.sdk-config.publish'),
  ('system:admin', 'admin.sdk-options.edit'),
  ('system:admin', 'admin.i18n.read'),
  ('system:admin', 'admin.i18n.translate'),
  ('system:admin', 'admin.i18n.publish'),
  ('system:admin', 'admin.attendance.correct'),
  ('system:admin', 'admin.roles.manage'),
  ('system:manager', 'admin.credit-requests.read'),
  ('system:manager', 'admin.credit-requests.decide'),
  ('system:manager', 'admin.agents.read'),
  ('system:manager', 'admin.agents.manage'),
  ('system:manager', 'admin.agents.proofs.edit'),
  ('system:manager', 'admin.agents.kyc.read'),
  ('system:manager', 'admin.agents.credentials.reset'),
  ('system:manager', 'admin.iibf.read'),
  ('system:manager', 'admin.iibf.review'),
  ('system:manager', 'admin.content.manage'),
  ('system:manager', 'admin.incidents.manage'),
  ('system:manager', 'admin.downloads.manage'),
  ('system:manager', 'admin.onboarding-config.read'),
  ('system:manager', 'admin.sdk-config.read'),
  ('system:manager', 'admin.i18n.read'),
  ('system:manager', 'support.tickets.read'),
  ('system:manager', 'support.tickets.reply'),
  ('system:officer', 'admin.credit-requests.read'),
  ('system:officer', 'admin.agents.read'),
  ('system:officer', 'admin.agents.proofs.edit'),
  ('system:officer', 'admin.agents.kyc.read'),
  ('system:officer', 'admin.iibf.read'),
  ('system:officer', 'admin.iibf.review'),
  ('system:officer', 'support.tickets.read'),
  ('system:support', 'admin.credit-requests.read'),
  ('system:support', 'admin.agents.read'),
  ('system:support', 'admin.agents.credentials.reset'),
  ('system:support', 'admin.incidents.manage'),
  ('system:support', 'support.tickets.read'),
  ('system:support', 'support.tickets.reply'),
  ('system:kyc_officer', 'kyc.cases.read'),
  ('system:kyc_officer', 'kyc.cases.mine'),
  ('system:kyc_officer', 'kyc.cases.decide'),
  ('system:kyc_officer', 'kyc.documents.verify'),
  ('system:kyc_manager', 'admin.onboarding-config.read'),
  ('system:kyc_manager', 'admin.sdk-config.read'),
  ('system:kyc_manager', 'admin.i18n.read'),
  ('system:kyc_manager', 'kyc.cases.read'),
  ('system:kyc_manager', 'kyc.cases.manage'),
  ('system:kyc_manager', 'kyc.documents.verify')
) AS p(resp_name, permission) ON r.name = p.resp_name
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Seed the 6 system roles
INSERT INTO "admin"."backoffice_roles" ("portal", "name", "description", "is_system", "status") VALUES
  ('admin', 'admin', 'System Administrator', true, 'active'),
  ('admin', 'manager', 'Operations Manager', true, 'active'),
  ('admin', 'officer', 'Operations Officer', true, 'active'),
  ('support', 'support', 'Support Agent', true, 'active'),
  ('kyc', 'kyc_officer', 'KYC Officer', true, 'active'),
  ('kyc', 'kyc_manager', 'KYC Manager', true, 'active')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Link each system role to its system responsibility
INSERT INTO "admin"."backoffice_role_responsibilities" ("role_id", "responsibility_id")
SELECT role.id, resp.id
FROM "admin"."backoffice_roles" role
JOIN "admin"."backoffice_responsibilities" resp
  ON resp.name = 'system:' || role.name AND resp.is_system = true
WHERE role.is_system = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Backfill backoffice_user_roles from existing backoffice_users.role column
INSERT INTO "admin"."backoffice_user_roles" ("user_id", "role_id", "status")
SELECT u.id, r.id, 'active'
FROM "admin"."backoffice_users" u
JOIN "admin"."backoffice_roles" r ON r.name = u.role AND r.is_system = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      "admin"."backoffice_responsibilities",
      "admin"."backoffice_responsibility_permissions",
      "admin"."backoffice_roles",
      "admin"."backoffice_role_responsibilities",
      "admin"."backoffice_user_roles"
    TO admin_app;
  END IF;
END $$;
