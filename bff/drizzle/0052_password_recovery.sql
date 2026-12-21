ALTER TABLE agent_credentials ADD COLUMN IF NOT EXISTS password_reset_at timestamptz;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_settings (
  id smallint PRIMARY KEY CONSTRAINT auth_settings_single_row_check CHECK (id = 1),
  password_reset_cool_off_minutes integer NOT NULL
    CONSTRAINT auth_settings_cool_off_range_check CHECK (password_reset_cool_off_minutes BETWEEN 0 AND 4320)
);
