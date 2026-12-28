CREATE SCHEMA IF NOT EXISTS "sales";
--> statement-breakpoint
CREATE TABLE "sales"."levels" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "label" text NOT NULL,
  "rank" integer NOT NULL,
  "requires_zone" boolean DEFAULT true NOT NULL,
  "requires_state" boolean DEFAULT false NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_levels_rank_check" CHECK ("rank" >= 1),
  CONSTRAINT "sales_levels_status_check" CHECK ("status" in ('active', 'retired')),
  CONSTRAINT "sales_levels_version_check" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_levels_active_label_lower_idx" ON "sales"."levels" USING btree (lower("label")) WHERE "status" = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_levels_active_rank_idx" ON "sales"."levels" USING btree ("rank") WHERE "status" = 'active';
--> statement-breakpoint
ALTER TABLE "admin"."backoffice_roles" DROP CONSTRAINT IF EXISTS "backoffice_roles_portal_check";
--> statement-breakpoint
ALTER TABLE "admin"."backoffice_roles" ADD CONSTRAINT "backoffice_roles_portal_check" CHECK ("portal" in ('admin', 'kyc', 'support', 'sales'));
--> statement-breakpoint
ALTER TABLE "admin"."backoffice_roles" ADD CONSTRAINT "backoffice_roles_id_portal_unique" UNIQUE ("id", "portal");
--> statement-breakpoint
CREATE TABLE "sales"."employees" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "employee_code" text NOT NULL,
  "full_name" text NOT NULL,
  "mobile" text NOT NULL,
  "email" text NOT NULL,
  "level_id" uuid NOT NULL REFERENCES "sales"."levels"("id"),
  "role_id" uuid NOT NULL REFERENCES "admin"."backoffice_roles"("id"),
  "role_portal" text DEFAULT 'sales' NOT NULL,
  "manager_id" uuid REFERENCES "sales"."employees"("id"),
  "zone" text,
  "state" text,
  "date_of_joining" date NOT NULL,
  "work_address" text NOT NULL,
  "work_city" text NOT NULL,
  "work_pincode" text NOT NULL,
  "district" text,
  "territory" text,
  "alternate_mobile" text,
  "status" text DEFAULT 'active' NOT NULL,
  "last_working_date" date,
  "deactivation_reason" text,
  "created_by" uuid REFERENCES "admin"."backoffice_users"("id"),
  "updated_by" uuid REFERENCES "admin"."backoffice_users"("id"),
  "last_sign_in_at" timestamp with time zone,
  "generation" integer DEFAULT 0 NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_employees_role_portal_check" CHECK ("role_portal" = 'sales'),
  CONSTRAINT "sales_employees_role_portal_fkey" FOREIGN KEY ("role_id", "role_portal") REFERENCES "admin"."backoffice_roles"("id", "portal"),
  CONSTRAINT "sales_employees_self_manager_check" CHECK ("manager_id" IS NULL OR "manager_id" <> "id"),
  CONSTRAINT "sales_employees_mobile_check" CHECK ("mobile" ~ '^[0-9]{10}$'),
  CONSTRAINT "sales_employees_alternate_mobile_check" CHECK ("alternate_mobile" IS NULL OR "alternate_mobile" ~ '^[0-9]{10}$'),
  CONSTRAINT "sales_employees_pincode_check" CHECK ("work_pincode" ~ '^[0-9]{6}$'),
  CONSTRAINT "sales_employees_zone_check" CHECK ("zone" IS NULL OR "zone" in ('North', 'South', 'East', 'West', 'Central')),
  CONSTRAINT "sales_employees_status_check" CHECK ("status" in ('active', 'inactive')),
  CONSTRAINT "sales_employees_inactive_fields_check" CHECK ("status" = 'active' OR ("last_working_date" IS NOT NULL AND "deactivation_reason" IS NOT NULL AND length(trim("deactivation_reason")) > 0)),
  CONSTRAINT "sales_employees_generation_check" CHECK ("generation" >= 0),
  CONSTRAINT "sales_employees_version_check" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_employees_code_lower_idx" ON "sales"."employees" USING btree (lower("employee_code"));
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_employees_active_mobile_idx" ON "sales"."employees" USING btree ("mobile") WHERE "status" = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_employees_email_lower_idx" ON "sales"."employees" USING btree (lower("email"));
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_employees_active_top_idx" ON "sales"."employees" USING btree ((1)) WHERE "manager_id" IS NULL AND "status" = 'active';
--> statement-breakpoint
CREATE INDEX "sales_employees_manager_idx" ON "sales"."employees" USING btree ("manager_id");
--> statement-breakpoint
CREATE INDEX "sales_employees_status_idx" ON "sales"."employees" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "sales_employees_level_idx" ON "sales"."employees" USING btree ("level_id");
--> statement-breakpoint
CREATE TABLE "sales"."tail_mappings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "viewer_employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "target_employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "status" text DEFAULT 'active' NOT NULL,
  "created_by" uuid REFERENCES "admin"."backoffice_users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "removed_by" uuid REFERENCES "admin"."backoffice_users"("id"),
  "removed_at" timestamp with time zone,
  "reason" text,
  CONSTRAINT "sales_tail_mappings_distinct_check" CHECK ("viewer_employee_id" <> "target_employee_id"),
  CONSTRAINT "sales_tail_mappings_status_check" CHECK ("status" in ('active', 'removed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_tail_mappings_active_pair_idx" ON "sales"."tail_mappings" USING btree ("viewer_employee_id", "target_employee_id") WHERE "status" = 'active';
--> statement-breakpoint
CREATE INDEX "sales_tail_mappings_viewer_idx" ON "sales"."tail_mappings" USING btree ("viewer_employee_id");
--> statement-breakpoint
CREATE INDEX "sales_tail_mappings_target_idx" ON "sales"."tail_mappings" USING btree ("target_employee_id");
--> statement-breakpoint
CREATE TABLE "sales"."employee_history" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "kind" text NOT NULL,
  "changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "actor_id" uuid REFERENCES "admin"."backoffice_users"("id"),
  "reason" text,
  "request_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sales_employee_history_emp_time_idx" ON "sales"."employee_history" USING btree ("employee_id", "created_at" DESC, "id" DESC);
--> statement-breakpoint
CREATE TABLE "sales"."level_history" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "level_id" uuid NOT NULL REFERENCES "sales"."levels"("id"),
  "kind" text NOT NULL,
  "changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "actor_id" uuid REFERENCES "admin"."backoffice_users"("id"),
  "reason" text,
  "request_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sales_level_history_level_time_idx" ON "sales"."level_history" USING btree ("level_id", "created_at" DESC, "id" DESC);
--> statement-breakpoint
INSERT INTO "sales"."levels" ("label", "rank", "requires_zone", "requires_state", "status") VALUES
  ('National Sales Head', 1, false, false, 'active'),
  ('Zonal Head', 2, true, false, 'active'),
  ('State Head', 3, true, true, 'active')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "admin"."backoffice_responsibilities" ("name", "description", "is_system", "status") VALUES
  ('system:sales_executive', 'System responsibility for sales_executive', true, 'active'),
  ('system:sales_manager', 'System responsibility for sales_manager', true, 'active')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
JOIN (
  VALUES
    ('system:admin', 'admin.employees.read'),
    ('system:admin', 'admin.employees.manage'),
    ('system:admin', 'admin.hierarchy.read'),
    ('system:admin', 'admin.hierarchy.manage'),
    ('system:sales_executive', 'sales.leads.read'),
    ('system:sales_executive', 'sales.leads.create'),
    ('system:sales_executive', 'sales.attendance.self'),
    ('system:sales_manager', 'sales.team.read'),
    ('system:sales_manager', 'sales.leads.read'),
    ('system:sales_manager', 'sales.leads.create'),
    ('system:sales_manager', 'sales.leads.remap'),
    ('system:sales_manager', 'sales.attendance.self'),
    ('system:sales_manager', 'sales.attendance.team')
) AS p("resp_name", "permission")
  ON r."name" = p."resp_name"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "admin"."backoffice_roles" ("portal", "name", "description", "is_system", "status") VALUES
  ('sales', 'sales_executive', 'Field Sales Executive', true, 'active'),
  ('sales', 'sales_manager', 'Sales Manager', true, 'active')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "admin"."backoffice_role_responsibilities" ("role_id", "responsibility_id")
SELECT role."id", resp."id"
FROM "admin"."backoffice_roles" role
JOIN "admin"."backoffice_responsibilities" resp
  ON resp."name" = 'system:' || role."name" AND resp."is_system" = true
WHERE role."is_system" = true AND role."portal" = 'sales'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT USAGE ON SCHEMA sales TO admin_app;
    GRANT SELECT, INSERT, UPDATE ON "sales"."levels", "sales"."employees", "sales"."tail_mappings" TO admin_app;
    GRANT SELECT, INSERT ON "sales"."employee_history", "sales"."level_history" TO admin_app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT USAGE ON SCHEMA sales TO app;
    GRANT SELECT ON "sales"."levels", "sales"."employees", "sales"."tail_mappings" TO app;
    GRANT UPDATE ("last_sign_in_at") ON "sales"."employees" TO app;
  END IF;
END $$;
