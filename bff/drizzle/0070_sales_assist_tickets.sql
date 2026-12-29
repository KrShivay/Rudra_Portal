CREATE TABLE "sales"."assist_tickets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "ticket_hash" text NOT NULL UNIQUE,
  "lead_id" uuid NOT NULL REFERENCES "sales"."leads"("id"),
  "employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "employee_session_id" uuid NOT NULL REFERENCES "sales"."sessions"("id"),
  "device_id" uuid NOT NULL REFERENCES "sales"."devices"("id"),
  "status" text DEFAULT 'issued' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "consumed_at" timestamp with time zone,
  "ended_at" timestamp with time zone,
  CONSTRAINT "sales_assist_tickets_status_check" CHECK ("status" in ('issued', 'consumed', 'superseded'))
);
--> statement-breakpoint
CREATE INDEX "sales_assist_tickets_lead_status_idx" ON "sales"."assist_tickets" USING btree ("lead_id", "status");
--> statement-breakpoint
CREATE INDEX "sales_assist_tickets_employee_idx" ON "sales"."assist_tickets" USING btree ("employee_id", "created_at" DESC);
--> statement-breakpoint
ALTER TABLE "public"."onboarding_bindings"
  ADD COLUMN "assisted_by_ref" uuid,
  ADD COLUMN "assist_lead_id" uuid REFERENCES "sales"."leads"("id"),
  ADD COLUMN "assist_employee_id" uuid REFERENCES "sales"."employees"("id"),
  ADD COLUMN "assist_ticket_id" uuid REFERENCES "sales"."assist_tickets"("id");
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_leads_application_idx" ON "sales"."leads" USING btree ("application_id") WHERE "application_id" is not null;
