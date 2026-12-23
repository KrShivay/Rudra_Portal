DROP INDEX IF EXISTS agent_integrity_exemptions_active_idx;
DROP TABLE IF EXISTS agent_integrity_exemptions;
DROP TABLE IF EXISTS security_settings;
ALTER TABLE standalone_transactions DROP COLUMN IF EXISTS location_check;
ALTER TABLE standalone_transactions DROP COLUMN IF EXISTS integrity;
ALTER TABLE money_submissions DROP COLUMN IF EXISTS location_check;
ALTER TABLE money_submissions DROP COLUMN IF EXISTS integrity;
