CREATE TABLE "sales"."visits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "subject_type" text NOT NULL,
  "subject_id" uuid NOT NULL,
  "interaction_type" text DEFAULT 'visit' NOT NULL,
  "employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "shop_photo_file_id" uuid REFERENCES "public"."sdk_files"("id"),
  "latitude" double precision,
  "longitude" double precision,
  "accuracy_m" double precision,
  "location_fix_at" timestamp with time zone,
  "distance_m" double precision,
  "outcome" text NOT NULL,
  "remarks" text,
  "next_visit_at" timestamp with time zone,
  "client_key" uuid NOT NULL,
  "request_hash" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_visits_subject_type_check" CHECK ("subject_type" in ('lead', 'joiner', 'overdue_loan')),
  CONSTRAINT "sales_visits_interaction_type_check" CHECK ("interaction_type" in ('visit', 'call')),
  CONSTRAINT "sales_visits_outcome_check" CHECK (length(trim("outcome")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_visits_employee_client_key_idx" ON "sales"."visits" USING btree ("employee_id", "client_key");
--> statement-breakpoint
CREATE INDEX "sales_visits_subject_created_idx" ON "sales"."visits" USING btree ("subject_type", "subject_id", "created_at" DESC, "id" DESC);
--> statement-breakpoint
CREATE INDEX "sales_visits_employee_created_idx" ON "sales"."visits" USING btree ("employee_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX "sales_leads_joiners_idx" ON "sales"."leads" USING btree ("owner_employee_id", "updated_at" DESC, "id" DESC)
  WHERE "status" = 'approved' AND "agent_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "sales_leads_agent_idx" ON "sales"."leads" USING btree ("agent_id")
  WHERE "agent_id" IS NOT NULL;
--> statement-breakpoint
INSERT INTO "public"."sdk_option_lists" ("key", "title_key", "owner_role_ids", "status") VALUES
  ('visitOutcomeData', 'options.visitOutcome.title', '{}', 'active')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "public"."sdk_option_items" ("list_key", "value", "label_key", "label_en", "label_hi", "sort", "status") VALUES
  ('visitOutcomeData', 'met_follow_up', 'options.visitOutcome.met_follow_up', 'Met - Follow up', 'मुलाक़ात हुई - फ़ॉलो-अप', 1, 'active'),
  ('visitOutcomeData', 'interested', 'options.visitOutcome.interested', 'Interested', 'इच्छुक', 2, 'active'),
  ('visitOutcomeData', 'shop_closed', 'options.visitOutcome.shop_closed', 'Shop closed', 'दुकान बंद', 3, 'active'),
  ('visitOutcomeData', 'not_available', 'options.visitOutcome.not_available', 'Owner not available', 'मालिक उपलब्ध नहीं', 4, 'active'),
  ('visitOutcomeData', 'issue_resolved', 'options.visitOutcome.issue_resolved', 'Issue resolved', 'समस्या हल हुई', 5, 'active')
ON CONFLICT ("list_key", "value") DO NOTHING;
--> statement-breakpoint
INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
JOIN (
  VALUES
    ('system:sales_executive', 'sales.joiners.read'),
    ('system:sales_executive', 'sales.visits.read'),
    ('system:sales_executive', 'sales.visits.create'),
    ('system:sales_manager', 'sales.joiners.read'),
    ('system:sales_manager', 'sales.visits.read'),
    ('system:sales_manager', 'sales.visits.create')
) AS p("resp_name", "permission")
  ON r."name" = p."resp_name"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT ON "sales"."visits" TO app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT ON "sales"."visits" TO admin_app;
  END IF;
END $$;
