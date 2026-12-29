-- Reviewed back-office runtime privileges. Run as postgres after migrations; idempotent.
-- Admin content/staff CRUD and agent support only. The migrator retains ownership and DDL.
-- Audit is append-only; the API inserts through the public parent table.
GRANT USAGE ON SCHEMA admin TO admin_app;
GRANT SELECT, INSERT, UPDATE ON admin.backoffice_users, admin.banners, admin.notices TO admin_app;
GRANT SELECT, INSERT, UPDATE ON admin.downloads TO admin_app;
GRANT SELECT, INSERT ON public.audit_log TO admin_app;
-- Row locks on agents and credentials serialize changes with portal sign-in and factor updates.
GRANT SELECT, INSERT, UPDATE ON public.agents TO admin_app;
GRANT USAGE ON SEQUENCE public.agent_code_seq TO admin_app;
GRANT SELECT, INSERT, UPDATE ON public.agent_credentials, public.auth_settings TO admin_app;
GRANT SELECT, INSERT, UPDATE ON public.agent_identity_proofs TO admin_app;
-- Staff updates entitlement status per agent; rows are never deleted.
GRANT SELECT, INSERT, UPDATE ON public.entitlements TO admin_app;
-- Staff manages funding accounts, reads requests/slips and queues decisions.
GRANT SELECT, INSERT, UPDATE ON public.credit_accounts TO admin_app;
GRANT SELECT ON public.credit_requests, public.credit_slips TO admin_app;
GRANT SELECT, INSERT ON public.credit_decisions TO admin_app;
-- Staff replies to support tickets and reviews IIBF certificates.
GRANT SELECT ON public.support_tickets TO admin_app;
GRANT UPDATE (status, reply_enc, replied_at, updated_at) ON public.support_tickets TO admin_app;
GRANT SELECT, INSERT ON public.support_remarks TO admin_app;
GRANT USAGE ON SEQUENCE public.support_remarks_id_seq TO admin_app;
GRANT SELECT ON public.agent_iibf_certificates TO admin_app;
GRANT UPDATE (status, review_reason, reviewed_at) ON public.agent_iibf_certificates TO admin_app;
-- KYC review summaries, assignment history and the shared Core scan cursor.
GRANT SELECT, INSERT, UPDATE ON admin.kyc_reviews TO admin_app;
GRANT SELECT, INSERT ON admin.kyc_assignments TO admin_app;
GRANT SELECT, UPDATE ON admin.kyc_sync TO admin_app;
GRANT SELECT (agent_id, business_name, email_enc, pin_code, post_office, district, state) ON public.agent_profiles TO admin_app;
-- Outbox queueing for temporary password delivery via the worker.
GRANT SELECT, INSERT, UPDATE ON public.outbox TO admin_app;
-- Service catalogue read/toggle and service incident status management.
GRANT SELECT, UPDATE (enabled, updated_at) ON public.service_catalogue TO admin_app;
GRANT SELECT, INSERT, UPDATE ON public.service_incidents TO admin_app;
-- Version history is retained. Version numbers are allocated in the write transaction.
GRANT SELECT, INSERT, UPDATE ON public.onboarding_configs TO admin_app;
-- Agent app device: read the bound device and revoke it with its refresh tokens (P10). Rows are never deleted.
GRANT SELECT (id, agent_id, model, app_version, biometric_public_key, status, bound_at, last_seen_at, revoked_at, revoked_reason)
  ON public.app_devices TO admin_app;
GRANT UPDATE (status, revoked_at, revoked_reason) ON public.app_devices TO admin_app;
GRANT SELECT (agent_id, device_id, status) ON public.app_refresh_tokens TO admin_app;
GRANT UPDATE (status, revoked_at, revoked_reason) ON public.app_refresh_tokens TO admin_app;
-- SDK branding and journeys: versions are created, edited as drafts and published. Rows are never deleted.
GRANT SELECT, INSERT, UPDATE ON public.sdk_configs TO admin_app;
-- Play Integrity & location settings, per-agent exemptions, and transaction check audit views (PI-1).
GRANT SELECT, INSERT, UPDATE ON public.security_settings, public.agent_integrity_exemptions TO admin_app;
GRANT SELECT ON public.money_submissions, public.standalone_transactions TO admin_app;
-- Roles and responsibilities (WP14). Roles, responsibilities and user-role assignments are never deleted.
GRANT SELECT, INSERT, UPDATE ON admin.backoffice_responsibilities, admin.backoffice_roles, admin.backoffice_user_roles TO admin_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON admin.backoffice_responsibility_permissions, admin.backoffice_role_responsibilities TO admin_app;
-- Attendance & geofence (WP19). Records are never deleted; corrections update status only.
GRANT SELECT ON public.attendance_events, public.sdk_clients TO admin_app;
GRANT UPDATE (status, corrected_by, correction_reason, corrected_at, updated_at) ON public.attendance_events TO admin_app;
GRANT SELECT, INSERT, UPDATE ON public.attendance_geofence_settings, public.attendance_geofence_points, public.attendance_tracking_settings TO admin_app;
-- Language packs and locales (WP13/WP17). Public routes read; admin translator creates/updates.
GRANT SELECT, INSERT, UPDATE ON public.i18n_locales, public.i18n_packs TO admin_app;
-- Default service entitlements per agent type (ONB-2). Rows are never deleted.
GRANT SELECT, INSERT, UPDATE ON public.default_services TO admin_app;
-- Sales hierarchy, employees, tail mappings, and append-only history (SALES-1). Append/update only.
GRANT USAGE ON SCHEMA sales TO admin_app;
GRANT SELECT, INSERT, UPDATE ON sales.levels, sales.employees, sales.tail_mappings TO admin_app;
GRANT SELECT, INSERT ON sales.employee_history, sales.level_history TO admin_app;
-- Sales leads transfer on employee deactivation & SDK dropdown option lists (SALES-11). No DELETE.
GRANT SELECT ON sales.leads TO admin_app;
GRANT UPDATE (owner_employee_id, version, updated_at) ON sales.leads TO admin_app;
GRANT SELECT, INSERT ON sales.lead_events TO admin_app;
GRANT SELECT, INSERT, UPDATE ON public.sdk_option_lists, public.sdk_option_items TO admin_app;
GRANT SELECT, INSERT ON public.sdk_option_history TO admin_app;
-- KYC case detail resolves assistedByRef to employee & lead metadata (SALES-16). Read-only, column-scoped.
GRANT SELECT (application_id, assisted_by_ref, assist_lead_id, assist_employee_id, assist_ticket_id) ON public.onboarding_bindings TO admin_app;
GRANT SELECT (id, created_at) ON sales.assist_tickets TO admin_app;
-- Sales visits (SALES-21): read-only, no UPDATE or DELETE.
GRANT SELECT ON sales.visits TO admin_app;
-- Sales overdue loans (SALES-22): admin writes batches/history (append-only) and loans (no DELETE).
GRANT SELECT, INSERT ON sales.overdue_upload_batches, sales.overdue_loan_history TO admin_app;
GRANT SELECT, INSERT, UPDATE ON sales.overdue_loans TO admin_app;
-- Sales reports (SALES-29): saved versions are append-only; publishing moves the pointer. No DELETE.
GRANT SELECT, INSERT ON sales.report_definitions, sales.report_versions TO admin_app;
GRANT UPDATE (status, published_version_id, version, updated_at) ON sales.report_definitions TO admin_app;
-- Earlier releases granted DELETE here; rows are now marked removed instead.
REVOKE DELETE ON admin.backoffice_users, admin.banners, admin.notices, admin.downloads, public.service_incidents FROM admin_app;
