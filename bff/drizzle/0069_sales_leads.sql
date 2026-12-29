CREATE TABLE "sales"."leads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "customer_type" text NOT NULL,
  "outcome" text NOT NULL,
  "status" text NOT NULL,
  "customer_name" text NOT NULL,
  "shop_name" text NOT NULL,
  "rmn" text NOT NULL,
  "shop_photo_file_id" uuid NOT NULL REFERENCES "public"."sdk_files"("id"),
  "latitude" double precision NOT NULL,
  "longitude" double precision NOT NULL,
  "accuracy_m" double precision NOT NULL,
  "location_fix_at" timestamp with time zone NOT NULL,
  "shop_address" text NOT NULL,
  "pincode" text NOT NULL,
  "city" text NOT NULL,
  "district" text NOT NULL,
  "state" text NOT NULL,
  "business_type" text NOT NULL,
  "business_potential" text NOT NULL,
  "remarks" text,
  "next_visit_at" timestamp with time zone,
  "email" text,
  "alternate_mobile" text,
  "products_interested" text[] DEFAULT '{}'::text[] NOT NULL,
  "competitor" text,
  "owner_employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "created_by_employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "application_id" uuid,
  "agent_id" uuid,
  "form_submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
  "kyc_submitted_at" timestamp with time zone,
  "idempotency_key" uuid NOT NULL,
  "request_hash" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_leads_customer_type_check" CHECK ("customer_type" in ('agent', 'merchant')),
  CONSTRAINT "sales_leads_outcome_check" CHECK ("outcome" in ('prospect', 'onboarding', 'not_interested')),
  CONSTRAINT "sales_leads_status_check" CHECK ("status" in ('new', 'onboarding_in_progress', 'kyc_submitted', 'approved', 'rejected', 'not_interested')),
  CONSTRAINT "sales_leads_rmn_check" CHECK ("rmn" ~ '^[6-9][0-9]{9}$'),
  CONSTRAINT "sales_leads_alternate_mobile_check" CHECK ("alternate_mobile" IS NULL OR "alternate_mobile" ~ '^[6-9][0-9]{9}$'),
  CONSTRAINT "sales_leads_pincode_check" CHECK ("pincode" ~ '^[0-9]{6}$'),
  CONSTRAINT "sales_leads_not_interested_remarks_check" CHECK ("status" <> 'not_interested' OR ("remarks" IS NOT NULL AND length(trim("remarks")) > 0)),
  CONSTRAINT "sales_leads_prospect_next_visit_check" CHECK ("outcome" <> 'prospect' OR "next_visit_at" IS NOT NULL),
  CONSTRAINT "sales_leads_version_check" CHECK ("version" >= 1)
);
--> statement-breakpoint
-- One OPEN lead per RMN. Open statuses are new, onboarding_in_progress, kyc_submitted, and rejected
-- (rejected stays open so the same or remapped employee can correct it; approved and not_interested free the RMN).
CREATE UNIQUE INDEX "sales_leads_open_rmn_idx" ON "sales"."leads" USING btree ("rmn")
  WHERE "status" IN ('new', 'onboarding_in_progress', 'kyc_submitted', 'rejected');
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_leads_creator_idem_idx" ON "sales"."leads" USING btree ("created_by_employee_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX "sales_leads_owner_status_idx" ON "sales"."leads" USING btree ("owner_employee_id", "status", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX "sales_leads_rmn_idx" ON "sales"."leads" USING btree ("rmn");
--> statement-breakpoint
CREATE INDEX "sales_leads_form_submitted_idx" ON "sales"."leads" USING btree ("form_submitted_at" DESC);
--> statement-breakpoint
CREATE TABLE "sales"."lead_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "lead_id" uuid NOT NULL REFERENCES "sales"."leads"("id"),
  "event_type" text NOT NULL,
  "actor_type" text NOT NULL,
  "actor_employee_id" uuid REFERENCES "sales"."employees"("id"),
  "actor_admin_id" uuid REFERENCES "admin"."backoffice_users"("id"),
  "from_status" text,
  "to_status" text,
  "from_owner_id" uuid REFERENCES "sales"."employees"("id"),
  "to_owner_id" uuid REFERENCES "sales"."employees"("id"),
  "changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "remark" text,
  "request_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_lead_events_type_check" CHECK ("event_type" in ('created', 'edited', 'status_changed', 'remapped', 'reopened', 'deactivation_transfer')),
  CONSTRAINT "sales_lead_events_actor_type_check" CHECK ("actor_type" in ('employee', 'admin', 'system'))
);
--> statement-breakpoint
CREATE INDEX "sales_lead_events_lead_time_idx" ON "sales"."lead_events" USING btree ("lead_id", "created_at" ASC, "id" ASC);
--> statement-breakpoint
ALTER TABLE "public"."sdk_option_items"
  ADD COLUMN "label_hi" text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE TABLE "public"."sdk_option_history" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "list_key" text NOT NULL REFERENCES "public"."sdk_option_lists"("key"),
  "item_id" uuid REFERENCES "public"."sdk_option_items"("id"),
  "kind" text NOT NULL,
  "changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "actor_id" uuid REFERENCES "admin"."backoffice_users"("id"),
  "reason" text,
  "request_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sdk_option_history_kind_check" CHECK ("kind" in ('list_created', 'item_added', 'item_updated', 'item_reordered', 'item_status_changed'))
);
--> statement-breakpoint
CREATE INDEX "sdk_option_history_list_time_idx" ON "public"."sdk_option_history" USING btree ("list_key", "created_at" DESC, "id" DESC);
--> statement-breakpoint
INSERT INTO "public"."sdk_option_lists" ("key", "title_key", "owner_role_ids", "status") VALUES
  ('businessTypeData', 'options.businessType.title', '{}', 'active'),
  ('businessPotentialData', 'options.businessPotential.title', '{}', 'active'),
  ('businessUpsellingData', 'options.businessUpselling.title', '{}', 'active')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "public"."sdk_option_items" ("list_key", "value", "label_key", "label_en", "label_hi", "sort", "status") VALUES
  ('businessTypeData', 'kirana', 'options.businessType.kirana', 'Kirana Store', 'किराना स्टोर', 1, 'active'),
  ('businessTypeData', 'pharmacy', 'options.businessType.pharmacy', 'Pharmacy', 'फ़ार्मेसी', 2, 'active'),
  ('businessTypeData', 'telecom', 'options.businessType.telecom', 'Mobile & Telecom', 'मोबाइल और टेलीकॉम', 3, 'active'),
  ('businessTypeData', 'travel', 'options.businessType.travel', 'Travel Agency', 'ट्रैवल एजेंसी', 4, 'active'),
  ('businessPotentialData', 'high', 'options.businessPotential.high', 'High (> 50k/month)', 'उच्च (> 50 हज़ार/माह)', 1, 'active'),
  ('businessPotentialData', 'medium', 'options.businessPotential.medium', 'Medium (10k-50k/month)', 'मध्यम (10-50 हज़ार/माह)', 2, 'active'),
  ('businessPotentialData', 'low', 'options.businessPotential.low', 'Low (< 10k/month)', 'कम (< 10 हज़ार/माह)', 3, 'active'),
  ('businessUpsellingData', 'aeps', 'options.businessUpselling.aeps', 'AePS', 'AePS', 1, 'active'),
  ('businessUpsellingData', 'dmt', 'options.businessUpselling.dmt', 'Money Transfer', 'मनी ट्रांसफ़र', 2, 'active'),
  ('businessUpsellingData', 'bbps', 'options.businessUpselling.bbps', 'Bill Payments', 'बिल भुगतान', 3, 'active'),
  ('businessUpsellingData', 'recharge', 'options.businessUpselling.recharge', 'Recharge', 'रीचार्ज', 4, 'active')
ON CONFLICT ("list_key", "value") DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE ON "sales"."leads" TO app;
    GRANT SELECT, INSERT ON "sales"."lead_events" TO app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT ON "sales"."leads" TO admin_app;
    GRANT UPDATE ("owner_employee_id", "version", "updated_at") ON "sales"."leads" TO admin_app;
    GRANT SELECT, INSERT ON "sales"."lead_events" TO admin_app;
    GRANT SELECT, INSERT, UPDATE ON "public"."sdk_option_lists", "public"."sdk_option_items" TO admin_app;
    GRANT SELECT, INSERT ON "public"."sdk_option_history" TO admin_app;
  END IF;
END $$;
