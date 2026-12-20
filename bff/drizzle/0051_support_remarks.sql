ALTER TABLE support_tickets
  ADD COLUMN IF NOT EXISTS service_code text,
  ADD COLUMN IF NOT EXISTS transaction_ref text,
  ADD COLUMN IF NOT EXISTS transaction_summary jsonb,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS support_remarks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES support_tickets(id),
  author_kind text NOT NULL CHECK (author_kind IN ('agent', 'staff')),
  staff_name text CHECK (author_kind = 'staff' OR staff_name IS NULL),
  text_enc text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS support_remarks_ticket_order_idx ON support_remarks(ticket_id, id);
--> statement-breakpoint
INSERT INTO support_remarks (ticket_id, author_kind, text_enc, created_at)
SELECT t.id, 'staff', t.reply_enc, COALESCE(t.replied_at, t.created_at)
FROM support_tickets t
WHERE t.reply_enc IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM support_remarks r
  WHERE r.ticket_id = t.id AND r.author_kind = 'staff' AND r.text_enc = t.reply_enc
    AND r.created_at = COALESCE(t.replied_at, t.created_at)
);
--> statement-breakpoint
UPDATE support_tickets
SET updated_at = GREATEST(updated_at, replied_at, created_at)
WHERE updated_at IS NULL OR replied_at > updated_at;
