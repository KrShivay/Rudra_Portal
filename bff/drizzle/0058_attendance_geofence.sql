CREATE TABLE "attendance_geofence_settings" (
  "id" smallint PRIMARY KEY CHECK ("id" = 1),
  "enabled" boolean NOT NULL DEFAULT false,
  "outside_action" text NOT NULL DEFAULT 'flag' CHECK ("outside_action" IN ('flag', 'reject')),
  "default_radius_m" integer NOT NULL DEFAULT 200 CHECK ("default_radius_m" BETWEEN 10 AND 50000),
  "updated_by" text,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
INSERT INTO "attendance_geofence_settings" ("id", "enabled", "outside_action", "default_radius_m")
VALUES (1, false, 'flag', 200)
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
CREATE TABLE "attendance_geofence_points" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "point_type" text NOT NULL DEFAULT 'office' CHECK ("point_type" IN ('office', 'beat')),
  "scope_type" text NOT NULL DEFAULT 'global' CHECK ("scope_type" IN ('global', 'team', 'user')),
  "scope_value" text,
  "lat" double precision NOT NULL,
  "lon" double precision NOT NULL,
  "radius_m" integer NOT NULL CHECK ("radius_m" BETWEEN 10 AND 50000),
  "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'inactive')),
  "created_by" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "attendance_geofence_points_lookup_idx"
  ON "attendance_geofence_points" ("status", "scope_type", "scope_value");
--> statement-breakpoint
ALTER TABLE "attendance_events"
  ADD COLUMN "idempotency_key" uuid,
  ADD COLUMN "request_hash" text,
  ADD COLUMN "team" text,
  ADD COLUMN "geofence_point_id" uuid REFERENCES "attendance_geofence_points"("id"),
  ADD COLUMN "geofence_distance_m" integer,
  ADD COLUMN "liveness_details" jsonb,
  ADD COLUMN "corrected_at" timestamptz,
  ADD COLUMN "device_info" jsonb;
--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_events_client_idem_idx"
  ON "attendance_events" ("client_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "attendance_events_date_subject_idx"
  ON "attendance_events" ("event_date", "subject", "status");
--> statement-breakpoint
INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
JOIN (
  VALUES
    ('system:admin', 'admin.attendance.read'),
    ('system:admin', 'admin.attendance.settings'),
    ('system:manager', 'admin.attendance.read')
) AS p("resp_name", "permission")
  ON r."name" = p."resp_name"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON public.attendance_geofence_settings, public.attendance_geofence_points TO app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT ON public.attendance_events, public.sdk_clients TO admin_app;
    GRANT UPDATE (status, corrected_by, correction_reason, corrected_at, updated_at) ON public.attendance_events TO admin_app;
    GRANT SELECT, INSERT, UPDATE ON public.attendance_geofence_settings, public.attendance_geofence_points TO admin_app;
  END IF;
END $$;
