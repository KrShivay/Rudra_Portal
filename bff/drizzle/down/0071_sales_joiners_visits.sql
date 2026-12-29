DELETE FROM "admin"."backoffice_responsibility_permissions"
WHERE "permission" IN ('sales.joiners.read', 'sales.visits.read', 'sales.visits.create');
--> statement-breakpoint
DELETE FROM "public"."sdk_option_items" WHERE "list_key" = 'visitOutcomeData';
--> statement-breakpoint
DELETE FROM "public"."sdk_option_lists" WHERE "key" = 'visitOutcomeData';
--> statement-breakpoint
DROP INDEX IF EXISTS "sales"."sales_leads_agent_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "sales"."sales_leads_joiners_idx";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."visits";
