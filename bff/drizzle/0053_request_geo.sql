ALTER TABLE credit_decisions ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE credit_edits ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE credit_requests ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE audit_log ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE transactions ADD COLUMN geo jsonb;
--> statement-breakpoint
ALTER TABLE standalone_transactions ADD COLUMN geo jsonb;
--> statement-breakpoint
CREATE TABLE session_locations (
  session_key text PRIMARY KEY,
  agent_id uuid NOT NULL,
  geo jsonb NOT NULL,
  received_at timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE money_submissions (
  id uuid PRIMARY KEY,
  agent_id uuid NOT NULL,
  operation text NOT NULL,
  geo jsonb,
  created_at timestamptz NOT NULL
);
