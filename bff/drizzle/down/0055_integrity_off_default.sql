ALTER TABLE security_settings ALTER COLUMN integrity_on_unavailable SET DEFAULT 'allow';
ALTER TABLE security_settings ALTER COLUMN integrity_enforcement SET DEFAULT 'log_only';
