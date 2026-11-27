CREATE TABLE audit_log_default PARTITION OF audit_log DEFAULT;
--> statement-breakpoint
-- Invoker rights: only the migrator can create partitions. Never grant runtime DDL.
CREATE FUNCTION provision_audit_partitions() RETURNS void LANGUAGE plpgsql AS $$
DECLARE month_start date; month_end date; partition_name text;
BEGIN
  PERFORM pg_advisory_xact_lock(75492310);
  FOR month_offset IN 0..3 LOOP
    month_start := (date_trunc('month', now() AT TIME ZONE 'UTC') + make_interval(months => month_offset))::date;
    month_end := (month_start + interval '1 month')::date;
    partition_name := 'audit_log_' || to_char(month_start, 'YYYY_MM');
    IF to_regclass('public.' || partition_name) IS NULL THEN
      -- Keep fallback rows append-only after missed maintenance; resume with future months.
      IF EXISTS (SELECT 1 FROM public.audit_log_default
                 WHERE at >= (month_start::text || ' 00:00:00+00')::timestamptz
                   AND at < (month_end::text || ' 00:00:00+00')::timestamptz) THEN
        RAISE WARNING 'Audit fallback contains rows; monthly partition skipped';
      ELSE
        EXECUTE format('CREATE TABLE public.%I PARTITION OF public.audit_log FOR VALUES FROM (%L) TO (%L)',
          partition_name, month_start::text || ' 00:00:00+00', month_end::text || ' 00:00:00+00');
      END IF;
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION provision_audit_partitions() FROM PUBLIC;
--> statement-breakpoint
SELECT provision_audit_partitions();
