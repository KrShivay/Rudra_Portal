ALTER TABLE money_submissions ADD COLUMN integrity jsonb;
--> statement-breakpoint
ALTER TABLE money_submissions ADD COLUMN location_check jsonb;
--> statement-breakpoint
ALTER TABLE standalone_transactions ADD COLUMN integrity jsonb;
--> statement-breakpoint
ALTER TABLE standalone_transactions ADD COLUMN location_check jsonb;
--> statement-breakpoint
CREATE TABLE security_settings (
  id smallint PRIMARY KEY CHECK (id = 1),
  integrity_enforcement text NOT NULL DEFAULT 'log_only' CHECK (integrity_enforcement IN ('off', 'log_only', 'enforce')),
  integrity_on_unavailable text NOT NULL DEFAULT 'allow' CHECK (integrity_on_unavailable IN ('allow', 'block')),
  integrity_require_licensed boolean NOT NULL DEFAULT true,
  location_money_max_accuracy_m integer NOT NULL DEFAULT 200 CHECK (location_money_max_accuracy_m BETWEEN 10 AND 5000),
  location_money_max_age_s integer NOT NULL DEFAULT 120 CHECK (location_money_max_age_s BETWEEN 10 AND 600),
  location_money_max_speed_kmh integer NOT NULL DEFAULT 250 CHECK (location_money_max_speed_kmh BETWEEN 10 AND 1000),
  location_money_min_travel_km integer NOT NULL DEFAULT 5 CHECK (location_money_min_travel_km BETWEEN 1 AND 500),
  location_money_baseline_reset_h integer NOT NULL DEFAULT 24 CHECK (location_money_baseline_reset_h BETWEEN 1 AND 720),
  location_money_allow_approximate boolean NOT NULL DEFAULT false,
  location_money_india_bounds boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE agent_integrity_exemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES agents(id),
  reason text NOT NULL,
  granted_by uuid NOT NULL,
  granted_by_email text NOT NULL,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid,
  revoke_reason text
);
--> statement-breakpoint
CREATE UNIQUE INDEX agent_integrity_exemptions_active_idx ON agent_integrity_exemptions (agent_id) WHERE revoked_at IS NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON public.security_settings, public.agent_integrity_exemptions TO app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.security_settings, public.agent_integrity_exemptions TO admin_app;
  END IF;
END $$;
