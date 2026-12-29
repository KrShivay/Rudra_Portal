CREATE TABLE "sales"."overdue_upload_batches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "file_digest" text NOT NULL,
  "as_of_date" date NOT NULL,
  "is_correction" boolean DEFAULT false NOT NULL,
  "reason" text NOT NULL,
  "total_rows" integer NOT NULL,
  "added_count" integer NOT NULL,
  "updated_count" integer NOT NULL,
  "unchanged_count" integer NOT NULL,
  "removed_count" integer NOT NULL,
  "warning_count" integer DEFAULT 0 NOT NULL,
  "uploaded_by" uuid REFERENCES "admin"."backoffice_users"("id"),
  "request_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_overdue_batches_digest_check" CHECK ("file_digest" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "sales_overdue_batches_counts_check" CHECK (
    "total_rows" > 0 AND "added_count" >= 0 AND "updated_count" >= 0
    AND "unchanged_count" >= 0 AND "removed_count" >= 0 AND "warning_count" >= 0
  )
);
--> statement-breakpoint
CREATE INDEX "sales_overdue_batches_created_idx" ON "sales"."overdue_upload_batches" USING btree ("created_at" DESC, "id" DESC);
--> statement-breakpoint
CREATE INDEX "sales_overdue_batches_as_of_idx" ON "sales"."overdue_upload_batches" USING btree ("as_of_date" DESC, "created_at" DESC);
--> statement-breakpoint
CREATE TABLE "sales"."overdue_loans" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "loan_id" text NOT NULL UNIQUE,
  "customer_name" text NOT NULL,
  "customer_mobile" text NOT NULL,
  "customer_type" text NOT NULL,
  "overdue_amount_paise" bigint NOT NULL,
  "dpd" integer NOT NULL,
  "assigned_employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "as_of_date" date NOT NULL,
  "shop_address" text NOT NULL,
  "pincode" text NOT NULL,
  "agent_code" text,
  "agent_id" uuid REFERENCES "public"."agents"("id"),
  "shop_name" text,
  "alternate_mobile" text,
  "lender" text,
  "loan_amount_paise" bigint,
  "edi_paise" bigint,
  "disbursal_date" date,
  "last_payment_date" date,
  "latitude" double precision,
  "longitude" double precision,
  "listed" boolean DEFAULT true NOT NULL,
  "first_seen_batch_id" uuid NOT NULL REFERENCES "sales"."overdue_upload_batches"("id"),
  "last_seen_batch_id" uuid NOT NULL REFERENCES "sales"."overdue_upload_batches"("id"),
  "version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_overdue_loans_customer_type_check" CHECK ("customer_type" in ('agent', 'merchant')),
  CONSTRAINT "sales_overdue_loans_amount_check" CHECK ("overdue_amount_paise" > 0),
  CONSTRAINT "sales_overdue_loans_dpd_check" CHECK ("dpd" >= 0),
  CONSTRAINT "sales_overdue_loans_loan_amount_check" CHECK ("loan_amount_paise" IS NULL OR "loan_amount_paise" > 0),
  CONSTRAINT "sales_overdue_loans_edi_check" CHECK ("edi_paise" IS NULL OR "edi_paise" > 0)
);
--> statement-breakpoint
CREATE INDEX "sales_overdue_loans_listed_employee_idx" ON "sales"."overdue_loans" USING btree ("assigned_employee_id", "dpd" DESC, "id" DESC)
  WHERE "listed" = true;
--> statement-breakpoint
CREATE INDEX "sales_overdue_loans_agent_idx" ON "sales"."overdue_loans" USING btree ("agent_id")
  WHERE "agent_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE "sales"."overdue_loan_history" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "overdue_loan_id" uuid NOT NULL REFERENCES "sales"."overdue_loans"("id"),
  "loan_id" text NOT NULL,
  "batch_id" uuid REFERENCES "sales"."overdue_upload_batches"("id"),
  "event_type" text NOT NULL,
  "customer_name" text NOT NULL,
  "customer_mobile" text NOT NULL,
  "customer_type" text NOT NULL,
  "overdue_amount_paise" bigint NOT NULL,
  "dpd" integer NOT NULL,
  "assigned_employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "as_of_date" date NOT NULL,
  "shop_address" text NOT NULL,
  "pincode" text NOT NULL,
  "agent_code" text,
  "agent_id" uuid REFERENCES "public"."agents"("id"),
  "shop_name" text,
  "alternate_mobile" text,
  "lender" text,
  "loan_amount_paise" bigint,
  "edi_paise" bigint,
  "disbursal_date" date,
  "last_payment_date" date,
  "latitude" double precision,
  "longitude" double precision,
  "listed" boolean NOT NULL,
  "actor_id" uuid REFERENCES "admin"."backoffice_users"("id"),
  "reason" text,
  "request_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_overdue_history_event_type_check" CHECK ("event_type" in ('upload_add', 'upload_update', 'upload_remove', 'upload_return', 'deactivation_transfer')),
  CONSTRAINT "sales_overdue_history_customer_type_check" CHECK ("customer_type" in ('agent', 'merchant'))
);
--> statement-breakpoint
CREATE INDEX "sales_overdue_history_loan_time_idx" ON "sales"."overdue_loan_history" USING btree ("overdue_loan_id", "created_at" DESC, "id" DESC);
--> statement-breakpoint
CREATE INDEX "sales_overdue_history_batch_idx" ON "sales"."overdue_loan_history" USING btree ("batch_id")
  WHERE "batch_id" IS NOT NULL;
--> statement-breakpoint
INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
JOIN (
  VALUES
    ('system:admin', 'admin.overdue.read'),
    ('system:admin', 'admin.overdue.manage')
) AS p("resp_name", "permission")
  ON r."name" = p."resp_name"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON "sales"."overdue_upload_batches", "sales"."overdue_loans", "sales"."overdue_loan_history" TO app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT, INSERT ON "sales"."overdue_upload_batches", "sales"."overdue_loan_history" TO admin_app;
    GRANT SELECT, INSERT, UPDATE ON "sales"."overdue_loans" TO admin_app;
  END IF;
END $$;
