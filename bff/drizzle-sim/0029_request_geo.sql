ALTER TABLE transactions ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE dmt_transfers ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE cms_payments ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE lic_payments ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE network_transfers ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE upi_collections ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE pg_payments ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE pg_transfer_writes ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE pg_top_ups ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE device_dispatches ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE credit_request_edits ADD COLUMN geo jsonb;
