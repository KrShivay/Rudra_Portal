-- Owner, 23 Dec 2026: Play Integrity off by default; when enforced, only passing apps are allowed.
ALTER TABLE security_settings ALTER COLUMN integrity_enforcement SET DEFAULT 'off';
--> statement-breakpoint
ALTER TABLE security_settings ALTER COLUMN integrity_on_unavailable SET DEFAULT 'block';
--> statement-breakpoint
INSERT INTO security_settings (id, integrity_enforcement, integrity_on_unavailable) VALUES (1, 'off', 'block')
ON CONFLICT (id) DO UPDATE SET integrity_enforcement = 'off', integrity_on_unavailable = 'block', updated_at = now();
