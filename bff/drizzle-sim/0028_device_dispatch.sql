CREATE TABLE device_subscriptions (
  agent_id uuid NOT NULL,
  id uuid NOT NULL,
  starts_on date NOT NULL,
  details jsonb NOT NULL,
  PRIMARY KEY (agent_id, id)
);
--> statement-breakpoint
CREATE INDEX device_subscriptions_page_idx ON device_subscriptions (agent_id, starts_on DESC, id DESC);
--> statement-breakpoint
CREATE TABLE device_dispatches (
  agent_id uuid NOT NULL,
  id uuid NOT NULL,
  booking_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL,
  details jsonb NOT NULL,
  PRIMARY KEY (agent_id, id)
);
--> statement-breakpoint
CREATE INDEX device_dispatches_page_idx ON device_dispatches (agent_id, created_at DESC, id DESC);
--> statement-breakpoint
CREATE INDEX device_dispatches_booking_idx ON device_dispatches (booking_id);
