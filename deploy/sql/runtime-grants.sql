-- Reviewed runtime privileges for the `app` role. Run as postgres after migrations; idempotent.
-- Derived from the BFF's runtime queries (bff/src/modules, excluding test-auth tools that run as
-- migrator). New tables or new statements need a reviewed change here. Never grant ownership,
-- DDL, TRUNCATE, migration-schema access or UPDATE/DELETE on audit_log.
GRANT SELECT, INSERT ON public.audit_log TO app;
GRANT SELECT, INSERT, UPDATE ON public.session_locations TO app;
GRANT SELECT, INSERT ON public.money_submissions TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outbox TO app;
-- Login and factor transactions lock the agent row (SELECT ... FOR UPDATE needs UPDATE on at
-- least one column). The onboarding worker also inserts newly approved agents.
GRANT SELECT, INSERT ON public.agents TO app;
GRANT USAGE ON SEQUENCE public.agent_code_seq TO app;
GRANT UPDATE (updated_at) ON public.agents TO app;
GRANT SELECT, INSERT, UPDATE ON public.agent_credentials TO app;
-- Read now; the identity-proof flow writes it later (P3a.2).
GRANT SELECT, INSERT, UPDATE ON public.agent_identity_proofs TO app;
GRANT SELECT, INSERT ON public.entitlements TO app;
GRANT SELECT ON public.default_services TO app;
-- The portal uses the catalogue to display available and unavailable services.
GRANT SELECT ON public.service_catalogue TO app;
GRANT SELECT ON public.service_incidents TO app;
-- Device registration upserts (INSERT ... ON CONFLICT DO UPDATE).
GRANT SELECT, INSERT, UPDATE ON public.devices TO app;
GRANT SELECT, INSERT, DELETE ON public.push_tokens TO app;
-- FCM marks dead tokens revoked; tokens are never deleted for that.
GRANT UPDATE (revoked_at) ON public.push_tokens TO app;
-- Create and reconcile transaction references.
GRANT SELECT, INSERT, UPDATE ON public.transactions TO app;
-- Track and reconcile CMS, LIC, PG, UPI and network submissions (status updates only).
GRANT SELECT, INSERT ON public.standalone_transactions TO app;
GRANT UPDATE (core_id, status, reason_code, completed_at, next_check_at, check_attempts, updated_at) ON public.standalone_transactions TO app;
-- Reserve, replay, and expire idempotency keys.
GRANT SELECT, INSERT, DELETE ON public.idempotency_keys TO app;
GRANT UPDATE (response_enc) ON public.idempotency_keys TO app;
-- Persist the Core change-feed position.
GRANT SELECT, INSERT, UPDATE ON public.core_feed_cursors TO app;
-- The portal may read published content. Staff credentials remain isolated.
GRANT USAGE ON SCHEMA admin TO app;
GRANT SELECT ON admin.banners, admin.notices TO app;
GRANT SELECT ON admin.downloads TO app;
-- Agent wallet funding, slip retention and decision processing.
GRANT SELECT ON public.credit_accounts TO app;
GRANT SELECT, INSERT, UPDATE ON public.credit_requests, public.credit_decisions TO app;
GRANT SELECT, INSERT ON public.credit_slips TO app;
-- Store and read masked recharge receipt details.
GRANT SELECT, INSERT ON public.recharge_receipts TO app;

GRANT SELECT, INSERT ON public.bbps_receipts TO app;
-- Money-transfer receipts and the sealed account numbers behind them.
GRANT SELECT, INSERT ON public.dmt_receipts TO app;
GRANT UPDATE (beneficiary_name, verification_ref_enc, verification_ref_hash) ON public.dmt_receipts TO app;
GRANT SELECT, INSERT ON public.dmt_beneficiary_accounts TO app;
GRANT UPDATE (removed_at) ON public.dmt_beneficiary_accounts TO app;

GRANT SELECT, INSERT, UPDATE (agent_auth_required) ON public.aeps_receipts TO app;

GRANT SELECT, INSERT ON public.settlement_accounts, public.settlement_receipts TO app;
GRANT UPDATE (holder_name, verification_ref_enc, verification_ref_hash, utr) ON public.settlement_receipts TO app;

GRANT SELECT, INSERT ON public.support_tickets TO app;
GRANT UPDATE (updated_at) ON public.support_tickets TO app;
GRANT SELECT, INSERT ON public.support_remarks TO app;
GRANT USAGE ON SEQUENCE public.support_remarks_id_seq TO app;

-- Agent profile, IIBF certificate, referrals and terms acceptance.
GRANT SELECT, INSERT, UPDATE ON public.agent_profiles, public.agent_iibf_certificates TO app;
GRANT SELECT ON public.postal_codes, public.agent_referrals TO app;
GRANT SELECT, INSERT ON public.agent_referral_codes, public.terms_acceptances TO app;

GRANT SELECT, INSERT, UPDATE ON public.onboarding_bindings TO app;
-- Replacing an upload marks the superseded document removed.
GRANT SELECT, INSERT, UPDATE ON public.onboarding_documents TO app;
-- The retention worker marks rows and never deletes them.
GRANT SELECT, INSERT ON public.onboarding_request_context TO app;
GRANT UPDATE (status, status_changed_at) ON public.onboarding_request_context TO app;
-- Server-driven onboarding config: BFF reads published/pinned versions and seeds v1 if empty.
GRANT SELECT, INSERT ON public.onboarding_configs TO app;
-- Field SDKs: no DELETE on any SDK table (status changes only).
GRANT SELECT ON public.sdk_clients, public.sdk_configs, public.sdk_option_lists, public.sdk_option_items, public.i18n_locales, public.i18n_packs, public.attendance_geofence_settings, public.attendance_geofence_points, public.attendance_tracking_settings TO app;
GRANT SELECT, INSERT ON public.sdk_files, public.sdk_submissions, public.sdk_location_points, public.attendance_events TO app;
GRANT UPDATE (status, updated_at) ON public.sdk_files TO app;
-- Agent app authentication retains device, PIN and token records through status changes.
GRANT SELECT, INSERT, UPDATE ON public.app_devices, public.app_pins, public.app_refresh_tokens TO app;
GRANT SELECT ON public.app_auth_settings, public.auth_settings TO app;
GRANT SELECT ON public.security_settings, public.agent_integrity_exemptions TO app;
-- 0048 settlement/credit parity (also granted in the migration).
GRANT SELECT, INSERT ON public.settlement_slips, public.credit_edits TO app;
GRANT UPDATE (status, error_code, processed_at) ON public.credit_edits TO app;
GRANT UPDATE (expired_at) ON public.credit_slips TO app;
-- Sales employee sign-in and hierarchy visibility (SALES-1). Read-only except last_sign_in_at.
GRANT USAGE ON SCHEMA sales TO app;
GRANT SELECT ON sales.levels, sales.employees, sales.tail_mappings TO app;
GRANT UPDATE (last_sign_in_at) ON sales.employees TO app;
-- Sales web and field app auth (SALES-6): sessions, devices, refresh tokens, and role permission lookup (never backoffice_users).
GRANT SELECT, INSERT ON sales.devices, sales.sessions, sales.refresh_tokens TO app;
GRANT UPDATE (status, revoked_reason, revoked_at, last_seen_at) ON sales.devices TO app;
GRANT UPDATE (status, ended_reason, last_seen_at, ended_at) ON sales.sessions TO app;
GRANT UPDATE (status, revoked_reason, revoked_at) ON sales.refresh_tokens TO app;
GRANT SELECT ON admin.backoffice_roles, admin.backoffice_role_responsibilities, admin.backoffice_responsibilities, admin.backoffice_responsibility_permissions TO app;
-- Sales leads (SALES-11): no DELETE on leads or append-only lead_events.
GRANT SELECT, INSERT, UPDATE ON sales.leads TO app;
GRANT SELECT, INSERT ON sales.lead_events TO app;
GRANT SELECT, INSERT, UPDATE ON sales.assist_tickets TO app;
-- Sales visits (SALES-21): append-only, no UPDATE or DELETE.
GRANT SELECT, INSERT ON sales.visits TO app;
-- Sales overdue loans: read and lock for capture, never change uploaded figures.
GRANT EXECUTE ON FUNCTION sales.lock_overdue_loan(uuid) TO app;
GRANT SELECT ON sales.overdue_upload_batches, sales.overdue_loans, sales.overdue_loan_history TO app;
-- Sales reports (SALES-28): the BFF only reads what admin has published.
GRANT SELECT ON sales.report_definitions, sales.report_versions TO app;
-- Background report files (SALES-31): expiry clears the file, never the row. No DELETE.
GRANT SELECT, INSERT ON sales.report_exports TO app;
GRANT UPDATE (status, request_enc, data_enc, row_count, capped, failure, attempts, started_at, finished_at, expires_at)
  ON sales.report_exports TO app;
-- Earlier releases granted DELETE here; rows are now marked removed instead.
REVOKE DELETE ON public.credit_slips, public.dmt_beneficiary_accounts, public.onboarding_documents FROM app;
