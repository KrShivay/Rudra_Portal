-- Stop the new API writers before rolling back.
DROP TABLE IF EXISTS auth_settings;
ALTER TABLE agent_credentials DROP COLUMN IF EXISTS password_reset_at;
