ALTER TABLE security_settings
  ADD COLUMN single_session text NOT NULL DEFAULT 'off'
  CHECK (single_session IN ('off', 'web_and_app_each', 'one_total'));
