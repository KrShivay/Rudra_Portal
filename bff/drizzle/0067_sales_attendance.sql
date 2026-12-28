-- Internal FK owner only. It cannot sign in via partner credentials.
INSERT INTO sdk_clients (id, tenant, name, client_id, secret_hash, status)
VALUES ('cf7006b3-bc17-4ac5-a872-bcc9cdb5e5eb', 'rudrapay-default', 'Sales', 'internal-sales-field', '', 'disabled');
--> statement-breakpoint
CREATE UNIQUE INDEX attendance_events_partner_daily_idx
ON attendance_events (client_id, subject, event_type, event_date)
WHERE status = 'recorded' AND client_id <> 'cf7006b3-bc17-4ac5-a872-bcc9cdb5e5eb';
--> statement-breakpoint
DROP INDEX attendance_events_daily_idx;
--> statement-breakpoint
CREATE UNIQUE INDEX attendance_events_partner_idem_idx
ON attendance_events (client_id, idempotency_key)
WHERE idempotency_key IS NOT NULL AND client_id <> 'cf7006b3-bc17-4ac5-a872-bcc9cdb5e5eb';
--> statement-breakpoint
CREATE UNIQUE INDEX attendance_events_employee_idem_idx
ON attendance_events (subject, idempotency_key)
WHERE idempotency_key IS NOT NULL AND client_id = 'cf7006b3-bc17-4ac5-a872-bcc9cdb5e5eb';
--> statement-breakpoint
DROP INDEX attendance_events_client_idem_idx;
