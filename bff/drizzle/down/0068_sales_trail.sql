DROP TABLE IF EXISTS "attendance_tracking_settings";
--> statement-breakpoint
DROP INDEX IF EXISTS "sdk_location_points_client_subject_fix_idx";
--> statement-breakpoint
ALTER TABLE "sdk_location_points" DROP COLUMN IF EXISTS "address";
