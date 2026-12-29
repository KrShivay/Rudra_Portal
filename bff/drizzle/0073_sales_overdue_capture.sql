ALTER TABLE "public"."sdk_option_items"
  ADD COLUMN "requires_next_date" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales"."visits"
  ADD COLUMN "payment_made" boolean,
  ADD COLUMN "payment_amount_paise" bigint,
  ADD COLUMN "payment_proof_file_id" uuid REFERENCES "public"."sdk_files"("id"),
  ADD COLUMN "non_payment_reason" text,
  ADD COLUMN "shop_address" text,
  ADD COLUMN "pincode" text,
  ADD COLUMN "alternate_mobile" text;
--> statement-breakpoint
ALTER TABLE "sales"."visits"
  ADD CONSTRAINT "sales_visits_visit_photo_check" CHECK (
    "interaction_type" <> 'visit' OR "shop_photo_file_id" IS NOT NULL
  ),
  ADD CONSTRAINT "sales_visits_overdue_payment_check" CHECK (
    "subject_type" <> 'overdue_loan' OR (
      "payment_made" IS NOT NULL AND (
        ("payment_made" = true AND "payment_amount_paise" IS NOT NULL AND "payment_amount_paise" > 0 AND "payment_proof_file_id" IS NOT NULL AND "non_payment_reason" IS NULL)
        OR
        ("payment_made" = false AND "payment_amount_paise" IS NULL AND "payment_proof_file_id" IS NULL AND "non_payment_reason" IS NOT NULL AND length(trim("non_payment_reason")) > 0)
      )
    )
  );
--> statement-breakpoint
-- Placeholder options in EN and HI for owner to edit in Lead Options.
INSERT INTO "public"."sdk_option_lists" ("key", "title_key", "owner_role_ids", "status") VALUES
  ('overdueCallOutcomeData', 'options.overdueCallOutcome.title', '{}', 'active'),
  ('nonPaymentReasonData', 'options.nonPaymentReason.title', '{}', 'active')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "public"."sdk_option_items" ("list_key", "value", "label_key", "label_en", "label_hi", "requires_next_date", "sort", "status") VALUES
  ('overdueCallOutcomeData', 'promise_to_pay', 'options.overdueCallOutcome.promise_to_pay', 'Promise to pay', 'भुगतान का वादा', true, 1, 'active'),
  ('overdueCallOutcomeData', 'paid', 'options.overdueCallOutcome.paid', 'Payment made', 'भुगतान हो गया', false, 2, 'active'),
  ('overdueCallOutcomeData', 'follow_up', 'options.overdueCallOutcome.follow_up', 'Follow up needed', 'फ़ॉलो-अप आवश्यक', true, 3, 'active'),
  ('overdueCallOutcomeData', 'not_reachable', 'options.overdueCallOutcome.not_reachable', 'Not reachable', 'संपर्क नहीं हो पाया', true, 4, 'active'),
  ('overdueCallOutcomeData', 'refused_to_pay', 'options.overdueCallOutcome.refused_to_pay', 'Refused to pay', 'भुगतान से इनकार', false, 5, 'active'),
  ('nonPaymentReasonData', 'financial_hardship', 'options.nonPaymentReason.financial_hardship', 'Financial hardship', 'आर्थिक कठिनाई', false, 1, 'active'),
  ('nonPaymentReasonData', 'business_slowdown', 'options.nonPaymentReason.business_slowdown', 'Business slowdown', 'व्यापार में मंदी', false, 2, 'active'),
  ('nonPaymentReasonData', 'dispute', 'options.nonPaymentReason.dispute', 'Amount or loan dispute', 'राशि या ऋण विवाद', false, 3, 'active'),
  ('nonPaymentReasonData', 'medical_emergency', 'options.nonPaymentReason.medical_emergency', 'Medical or family emergency', 'चिकित्सा या पारिवारिक आपातकाल', false, 4, 'active'),
  ('nonPaymentReasonData', 'other', 'options.nonPaymentReason.other', 'Other', 'अन्य', false, 5, 'active')
ON CONFLICT ("list_key", "value") DO NOTHING;
--> statement-breakpoint
INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
JOIN (
  VALUES
    ('system:sales_executive', 'sales.overdue.read'),
    ('system:sales_executive', 'sales.overdue.capture'),
    ('system:sales_manager', 'sales.overdue.read'),
    ('system:sales_manager', 'sales.overdue.capture')
) AS p("resp_name", "permission")
  ON r."name" = p."resp_name"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- SELECT FOR SHARE requires UPDATE privileges. Allow only this lock, never a loan edit.
CREATE FUNCTION sales.lock_overdue_loan(uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$ SELECT 1 FROM sales.overdue_loans WHERE id = $1 FOR SHARE $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION sales.lock_overdue_loan(uuid) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT EXECUTE ON FUNCTION sales.lock_overdue_loan(uuid) TO app;
  END IF;
END $$;
