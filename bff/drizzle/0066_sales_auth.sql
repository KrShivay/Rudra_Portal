CREATE TABLE "sales"."devices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "install_id" text NOT NULL,
  "model" text NOT NULL,
  "app_version" text NOT NULL,
  "public_key" text NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "revoked_reason" text,
  "revoked_at" timestamp with time zone,
  "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "bound_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_devices_status_check" CHECK ("status" in ('active', 'revoked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_devices_active_employee_idx" ON "sales"."devices" USING btree ("employee_id") WHERE "status" = 'active';
--> statement-breakpoint
CREATE INDEX "sales_devices_employee_idx" ON "sales"."devices" USING btree ("employee_id");
--> statement-breakpoint
CREATE TABLE "sales"."sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "surface" text NOT NULL,
  "device_id" uuid REFERENCES "sales"."devices"("id"),
  "generation" integer NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "ended_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "ended_at" timestamp with time zone,
  CONSTRAINT "sales_sessions_surface_check" CHECK ("surface" in ('sales', 'field')),
  CONSTRAINT "sales_sessions_status_check" CHECK ("status" in ('active', 'replaced', 'ended'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_sessions_active_employee_idx" ON "sales"."sessions" USING btree ("employee_id") WHERE "status" = 'active';
--> statement-breakpoint
CREATE INDEX "sales_sessions_employee_idx" ON "sales"."sessions" USING btree ("employee_id");
--> statement-breakpoint
CREATE TABLE "sales"."refresh_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "employee_id" uuid NOT NULL REFERENCES "sales"."employees"("id"),
  "device_id" uuid NOT NULL REFERENCES "sales"."devices"("id"),
  "family_id" uuid NOT NULL,
  "token_hash" text NOT NULL UNIQUE,
  "generation" integer NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "revoked_reason" text,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "sales_refresh_tokens_status_check" CHECK ("status" in ('active', 'rotated', 'revoked'))
);
--> statement-breakpoint
CREATE INDEX "sales_refresh_tokens_employee_idx" ON "sales"."refresh_tokens" USING btree ("employee_id");
--> statement-breakpoint
CREATE INDEX "sales_refresh_tokens_family_idx" ON "sales"."refresh_tokens" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "sales_refresh_tokens_device_idx" ON "sales"."refresh_tokens" USING btree ("device_id");
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT ON "sales"."devices", "sales"."sessions", "sales"."refresh_tokens" TO app;
    GRANT UPDATE ("status", "revoked_reason", "revoked_at", "last_seen_at") ON "sales"."devices" TO app;
    GRANT UPDATE ("status", "ended_reason", "last_seen_at", "ended_at") ON "sales"."sessions" TO app;
    GRANT UPDATE ("status", "revoked_reason", "revoked_at") ON "sales"."refresh_tokens" TO app;
    GRANT SELECT ON
      "admin"."backoffice_roles",
      "admin"."backoffice_role_responsibilities",
      "admin"."backoffice_responsibilities",
      "admin"."backoffice_responsibility_permissions"
      TO app;
  END IF;
END $$;
