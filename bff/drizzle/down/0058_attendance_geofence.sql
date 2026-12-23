DELETE FROM "admin"."backoffice_responsibility_permissions" rp
USING "admin"."backoffice_responsibilities" r
WHERE rp."responsibility_id" = r."id"
  AND (
    (r."name" = 'system:admin' AND rp."permission" IN ('admin.attendance.read', 'admin.attendance.settings'))
    OR (r."name" = 'system:manager' AND rp."permission" = 'admin.attendance.read')
  );
--> statement-breakpoint
DROP INDEX IF EXISTS "attendance_events_date_subject_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "attendance_events_client_idem_idx";
--> statement-breakpoint
ALTER TABLE "attendance_events"
  DROP COLUMN IF EXISTS "device_info",
  DROP COLUMN IF EXISTS "corrected_at",
  DROP COLUMN IF EXISTS "liveness_details",
  DROP COLUMN IF EXISTS "geofence_distance_m",
  DROP COLUMN IF EXISTS "geofence_point_id",
  DROP COLUMN IF EXISTS "team",
  DROP COLUMN IF EXISTS "request_hash",
  DROP COLUMN IF EXISTS "idempotency_key";
--> statement-breakpoint
DROP INDEX IF EXISTS "attendance_geofence_points_lookup_idx";
--> statement-breakpoint
DROP TABLE IF EXISTS "attendance_geofence_points";
--> statement-breakpoint
DROP TABLE IF EXISTS "attendance_geofence_settings";
