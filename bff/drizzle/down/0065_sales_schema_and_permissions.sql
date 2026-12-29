DROP TABLE IF EXISTS "sales"."level_history";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."employee_history";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."tail_mappings";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."employees";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."levels";
--> statement-breakpoint
DROP SCHEMA IF EXISTS "sales";
--> statement-breakpoint
DELETE FROM "admin"."backoffice_role_responsibilities"
WHERE "role_id" IN (
  SELECT "id" FROM "admin"."backoffice_roles" WHERE "portal" = 'sales'
);
--> statement-breakpoint
DELETE FROM "admin"."backoffice_roles" WHERE "portal" = 'sales';
--> statement-breakpoint
DELETE FROM "admin"."backoffice_responsibility_permissions"
WHERE "permission" IN (
  'admin.employees.read',
  'admin.employees.manage',
  'admin.hierarchy.read',
  'admin.hierarchy.manage',
  'sales.team.read',
  'sales.leads.read',
  'sales.leads.create',
  'sales.leads.remap',
  'sales.attendance.self',
  'sales.attendance.team'
)
-- Later migrations add permissions to the two sales responsibilities and leave them on rollback.
OR "responsibility_id" IN (
  SELECT "id" FROM "admin"."backoffice_responsibilities"
  WHERE "name" IN ('system:sales_executive', 'system:sales_manager')
);
--> statement-breakpoint
DELETE FROM "admin"."backoffice_responsibilities"
WHERE "name" IN ('system:sales_executive', 'system:sales_manager');
--> statement-breakpoint
ALTER TABLE "admin"."backoffice_roles" DROP CONSTRAINT IF EXISTS "backoffice_roles_id_portal_unique";
--> statement-breakpoint
ALTER TABLE "admin"."backoffice_roles" DROP CONSTRAINT IF EXISTS "backoffice_roles_portal_check";
--> statement-breakpoint
ALTER TABLE "admin"."backoffice_roles" ADD CONSTRAINT "backoffice_roles_portal_check" CHECK ("portal" in ('admin', 'kyc', 'support'));
