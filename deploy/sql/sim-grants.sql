-- Reviewed simulator runtime privileges; run on coresim as postgres after migration.
GRANT USAGE ON SCHEMA public TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallets, public.transactions, public.ledger_entries, public.changes, public.scenario_rules TO coresim_app;
GRANT USAGE ON SEQUENCE public.changes_seq_seq, public.ledger_entries_id_seq, public.scenario_rules_id_seq TO coresim_app;

GRANT SELECT, INSERT, DELETE ON public.bbps_fetches TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dmt_senders, public.dmt_beneficiaries, public.dmt_otp_requests, public.dmt_quotes, public.dmt_transfers TO coresim_app;
-- The table-level dmt_transfers grant also covers account_hash, ifsc and verification_used_at.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.aeps_agent_auth TO coresim_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.settlement_accounts, public.settlement_verifications, public.settlement_quotes TO coresim_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.device_bookings TO coresim_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_kyc, public.agent_kyc_sessions, public.partner_kyc_items TO coresim_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.subagent_managers, public.sub_agents TO coresim_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.upi_collections, public.upi_scenarios TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pg_accounts, public.pg_payments TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_fetches, public.cms_payments TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.network_consents, public.network_quotes, public.network_transfers TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lic_fetches, public.lic_payments TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.kyc_reviews TO coresim_app;
GRANT SELECT, INSERT ON public.kyc_review_writes TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.onboarding_applications, public.onboarding_attempts, public.onboarding_files TO coresim_app;
GRANT SELECT, INSERT ON public.onboarding_writes TO coresim_app;
GRANT SELECT, INSERT, DELETE ON public.kyc_review_changes TO coresim_app;
GRANT USAGE ON SEQUENCE public.kyc_review_changes_seq_seq TO coresim_app;
