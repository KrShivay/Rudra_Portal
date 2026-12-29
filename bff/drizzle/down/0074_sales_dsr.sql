-- Preserve role mappings, including any that predated this migration.
DROP INDEX IF EXISTS sales.sales_visits_work_time_idx;
--> statement-breakpoint
DROP INDEX IF EXISTS sales.sales_lead_events_time_idx;
--> statement-breakpoint
DROP INDEX IF EXISTS sales.sales_leads_fix_idx;
