-- Run after stopping the new writers. The previous binaries use the legacy
-- columns. Keep the additive storage so rollback preserves the full history
-- and linked transaction snapshots, including across reapplication.
UPDATE support_tickets t
SET reply_enc = r.text_enc, replied_at = r.created_at
FROM (
  SELECT DISTINCT ON (ticket_id) ticket_id, text_enc, created_at
  FROM support_remarks
  WHERE author_kind = 'staff'
  ORDER BY ticket_id, id DESC
) r
WHERE t.id = r.ticket_id
  AND (t.replied_at IS NULL OR t.replied_at <= r.created_at);
