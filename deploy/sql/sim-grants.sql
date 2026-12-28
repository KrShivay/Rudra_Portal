-- Reviewed simulator runtime privileges; run on coresim as postgres after migration.
GRANT USAGE ON SCHEMA public TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallets, public.transactions, public.ledger_entries, public.changes, public.scenario_rules TO coresim_app;
GRANT USAGE ON SEQUENCE public.changes_seq_seq, public.ledger_entries_id_seq, public.scenario_rules_id_seq TO coresim_app;

GRANT SELECT, INSERT, DELETE ON public.bbps_fetches, public.bbps_quotes TO coresim_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dmt_senders, public.dmt_beneficiaries, public.dmt_otp_requests, public.dmt_quotes, public.dmt_transfers TO coresim_app;
-- The table-level dmt_transfers grant also covers account_hash, ifsc and verification_used_at.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.aeps_agent_auth TO coresim_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.settlement_accounts, public.settlement_verifications, public.settlement_quotes TO coresim_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.device_bookings, public.device_subscriptions, public.device_dispatches TO coresim_app;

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
-- 15 Dec 2026: BBPS consent/complaints, credit edits, PG-1a/PG-1b tables (no code path deletes from them).
GRANT SELECT, INSERT, UPDATE ON public.bbps_consents, public.bbps_complaints, public.credit_request_edits TO coresim_app;
GRANT SELECT, INSERT, UPDATE ON public.pg_wallets, public.pg_customers, public.pg_customer_otps, public.pg_kyc_sessions, public.pg_bank_verifications, public.pg_settlements TO coresim_app;
GRANT SELECT, INSERT, UPDATE ON public.pg_imps_access, public.pg_imps_senders, public.pg_imps_beneficiaries, public.pg_imps_otps, public.pg_imps_verifications, public.pg_top_ups, public.pg_transfer_writes TO coresim_app;
GRANT SELECT, INSERT, UPDATE ON public.aeps_intents TO coresim_app;
GRANT SELECT, INSERT ON public.aeps_agent_ekyc TO coresim_app;
GRANT SELECT, INSERT, DELETE ON public.pg_bill_fetches TO coresim_app;
GRANT SELECT ON public.registration_options TO coresim_app;
GRANT SELECT, INSERT, UPDATE ON public.registration_state TO coresim_app;
GRANT SELECT, INSERT ON public.registration_writes TO coresim_app;
GRANT SELECT, INSERT, UPDATE ON public.kyc_review_reasons TO coresim_app;
GRANT SELECT, INSERT ON public.kyc_review_reason_writes TO coresim_app;
