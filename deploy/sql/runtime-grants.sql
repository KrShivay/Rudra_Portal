-- Reviewed runtime privileges for the `app` role. Run as postgres after migrations; idempotent.
-- Derived from the BFF's runtime queries (bff/src/modules, excluding test-auth tools that run as
-- migrator). New tables or new statements need a reviewed change here. Never grant ownership,
-- DDL, TRUNCATE, migration-schema access or UPDATE/DELETE on audit_log.
GRANT SELECT, INSERT ON public.audit_log TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outbox TO app;
-- Login and factor transactions lock the agent row (SELECT ... FOR UPDATE needs UPDATE on at
-- least one column). The onboarding worker also inserts newly approved agents.
GRANT SELECT, INSERT ON public.agents TO app;
GRANT UPDATE (updated_at) ON public.agents TO app;
GRANT SELECT, INSERT, UPDATE ON public.agent_credentials TO app;
-- Read now; the identity-proof flow writes it later (P3a.2).
GRANT SELECT, INSERT, UPDATE ON public.agent_identity_proofs TO app;
GRANT SELECT ON public.entitlements TO app;
-- The portal uses the catalogue to display available and unavailable services.
GRANT SELECT ON public.service_catalogue TO app;
GRANT SELECT ON public.service_incidents TO app;
-- Device registration upserts (INSERT ... ON CONFLICT DO UPDATE).
GRANT SELECT, INSERT, UPDATE ON public.devices TO app;
GRANT SELECT, INSERT, DELETE ON public.push_tokens TO app;
-- Create and reconcile transaction references.
GRANT SELECT, INSERT, UPDATE ON public.transactions TO app;
-- Reserve, replay, and expire idempotency keys.
GRANT SELECT, INSERT, DELETE ON public.idempotency_keys TO app;
-- Persist the Core change-feed position.
GRANT SELECT, INSERT, UPDATE ON public.core_feed_cursors TO app;
-- The portal may read published content. Staff credentials remain isolated.
GRANT USAGE ON SCHEMA admin TO app;
GRANT SELECT ON admin.banners, admin.notices TO app;
GRANT SELECT ON admin.downloads TO app;
-- Agent wallet funding, slip retention and decision processing.
GRANT SELECT ON public.credit_accounts TO app;
GRANT SELECT, INSERT, UPDATE ON public.credit_requests, public.credit_decisions TO app;
GRANT SELECT, INSERT, DELETE ON public.credit_slips TO app;
-- Store and read masked recharge receipt details.
GRANT SELECT, INSERT ON public.recharge_receipts TO app;

GRANT SELECT, INSERT ON public.bbps_receipts TO app;
-- Money-transfer receipts and the sealed account numbers behind them.
GRANT SELECT, INSERT ON public.dmt_receipts TO app;
GRANT UPDATE (beneficiary_name, verification_ref_enc, verification_ref_hash) ON public.dmt_receipts TO app;
GRANT SELECT, INSERT, DELETE ON public.dmt_beneficiary_accounts TO app;

GRANT SELECT, INSERT, UPDATE (agent_auth_required) ON public.aeps_receipts TO app;

GRANT SELECT, INSERT ON public.settlement_accounts, public.settlement_receipts TO app;
GRANT UPDATE (holder_name, verification_ref_enc, verification_ref_hash, utr) ON public.settlement_receipts TO app;

GRANT SELECT, INSERT ON public.support_tickets TO app;

-- Agent profile, IIBF certificate, referrals and terms acceptance.
GRANT SELECT, INSERT, UPDATE ON public.agent_profiles, public.agent_iibf_certificates TO app;
GRANT SELECT ON public.postal_codes, public.agent_referrals TO app;
GRANT SELECT, INSERT ON public.agent_referral_codes, public.terms_acceptances TO app;

GRANT SELECT, INSERT, UPDATE ON public.onboarding_bindings TO app;
-- Replacing an upload prunes the superseded document.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.onboarding_documents TO app;
