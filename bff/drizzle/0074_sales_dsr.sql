INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT "id", 'sales.dsr.read'
FROM "admin"."backoffice_responsibilities"
WHERE "name" IN ('system:sales_executive', 'system:sales_manager')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE INDEX sales_leads_fix_idx ON sales.leads (location_fix_at);
--> statement-breakpoint
CREATE INDEX sales_lead_events_time_idx ON sales.lead_events (created_at);
--> statement-breakpoint
CREATE INDEX sales_visits_work_time_idx ON sales.visits (coalesce(location_fix_at, created_at));
