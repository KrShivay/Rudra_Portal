DELETE FROM "admin"."backoffice_responsibility_permissions"
WHERE "permission" IN ('admin.overdue.read', 'admin.overdue.manage');
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."overdue_loan_history";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."overdue_loans";
--> statement-breakpoint
DROP TABLE IF EXISTS "sales"."overdue_upload_batches";
