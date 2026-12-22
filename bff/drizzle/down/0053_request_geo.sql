DROP TABLE money_submissions;
DROP TABLE session_locations;
ALTER TABLE audit_log DROP COLUMN geo;
ALTER TABLE transactions DROP COLUMN geo;
ALTER TABLE standalone_transactions DROP COLUMN geo;
ALTER TABLE credit_requests DROP COLUMN geo;
ALTER TABLE credit_edits DROP COLUMN geo;
ALTER TABLE credit_decisions DROP COLUMN geo;
