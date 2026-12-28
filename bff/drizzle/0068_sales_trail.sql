ALTER TABLE "sdk_location_points"
  ADD COLUMN "address" text;
--> statement-breakpoint
CREATE INDEX "sdk_location_points_client_subject_fix_idx"
  ON "sdk_location_points" ("client_id", "subject", "fix_time");
--> statement-breakpoint
-- One row per day a change starts, so past days keep the values they had.
CREATE TABLE "attendance_tracking_settings" (
  "effective_from" date PRIMARY KEY,
  "tracking_interval_minutes" integer NOT NULL DEFAULT 5 CHECK ("tracking_interval_minutes" BETWEEN 1 AND 60),
  "tracking_end_time" text NOT NULL DEFAULT '20:00' CHECK ("tracking_end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  "updated_by" text,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
INSERT INTO "attendance_tracking_settings" ("effective_from", "tracking_interval_minutes", "tracking_end_time")
VALUES ('2000-01-01', 5, '20:00')
ON CONFLICT ("effective_from") DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON public.attendance_tracking_settings TO app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.attendance_tracking_settings TO admin_app;
  END IF;
END $$;
