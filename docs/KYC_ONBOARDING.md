# KYC portal and Android onboarding SDK

Decisions and ownership for the KYC portal (`kyc/web` on admin-api) and the onboarding SDK (`mobile/android/onboarding`, demo host `onboarding-demo`). Both are built. The open queue is only in the project plan. Approved step flow: [ONBOARDING_FLOW.md](ONBOARDING_FLOW.md). Screen and parity decisions: [PARITY_DECISIONS.md](PARITY_DECISIONS.md).

## Approval, services and rejection

- Approval gives the agent the default services from the admin setting (`bbps`, `recharge`, `network` at first). A change affects only later approvals. Credentials go by SMS, and by email too when it was verified; an email failure never repeats the SMS.
- Admin can switch a service off for everyone or for chosen agents, and block an agent, which signs them out everywhere. With a service off, history and receipts stay open and an accepted payment can still be retried with its key.
- Reject reasons are an admin list; they are retired, never deleted, and `OTHER` cannot be retired. A remark with an Aadhaar or PAN number is refused. A rejection must name at least one document or field.
- After a correction the officer sees what changed. A masked field that was typed again always counts as changed, because equal masks do not prove equal values.

## Legacy references (read only)

- KYC portal: `~/Documents/gitlabs/EPA_PORTALS_WORKING/kycportal` (the parity pass read `~/Documents/gitlabs/EPA_PORTALS/PORTALS/kycportal`).
- Onboarding SDK: `~/Documents/gitlabs/android-mobi`.

Do not copy credentials, endpoints, package names or brand names from either. The legacy `settings.gradle` holds a CodeArtifact token and a commented Maven password: the owner should rotate them.

## Owner decisions

23 November 2026 unless dated otherwise.

- KYC portal: a **separate app on admin-api** (own origin and sign-in page). Staff accounts, sessions, audit and roles stay in admin-api.
- Android: Kotlin and Jetpack Compose AAR embedded by a host app, plus a demo host. MVVM, coroutines, typed client. The code lives in this monorepo.
- KYC roles: `kyc_officer` (queue, review, own report) and `kyc_manager` (dashboards, reassign, all reports), plus separate grants for agent CRM views, agent profile edit and image verification.
- KYC case flow: pending → assigned → approved or rejected. A manager reassigns open cases. No send-back: corrections come through a new re-KYC case. Approved and rejected are final.
- Completed cases are read only; image verification works only on open cases.
- Reports: manager-only CSV export (case reference, agent mobile, status, officer, dates, reason codes), same 7-day range as the screen filter, no Aadhaar or PAN numbers, audited.
- SDK host contract: a typed activity result, plus an adapter for the legacy launch extras and result names.
- Aadhaar: online OTP eKYC and the hosted identity wallet, both simulated until partner contracts exist.
- First release: penny drop with name-mismatch consent and cheque or bank proof; eSign of the agreement with a consent checkbox. Bank-statement provider and onboarding payment are out. Agent types: agent and distributor. GSTIN optional.
- Re-KYC reuses the signed agreement and consent on file; ask again only when none is on file.
- Merchant CRM and loan profile are out of scope.
- Agent profile edit: every staff edit needs a reason, is audited and opens a new KYC review; approved records never change silently. Lookups are by mobile or PAN and show only `agentPanMasked`. A pending review blocks edits (`409 KYC_REVIEW_OPEN`). Staff need the `kyc_profile_edit` grant.
- Approval of a new applicant: the BFF creates the agent and sends a temporary password by SMS (`TEMP_CREDENTIAL_TTL_HOURS`). First login forces a password change, then PIN and TPIN setup.
- Step flow order comes from the BFF and Core contract, not from the app.
- 25 November: one entry for new and returning applicants. After the mobile OTP the server decides: new, draft, under review or registered. Minimum age 18.
- 3 December: onboarding config lives in BFF Postgres and is edited in admin web. It drives native screens, not a generic form engine. The app picks up changes on launch and on resume; an application in progress keeps its pinned version.

## Ownership

- Applications, KYC records and documents, final review outcomes and partner checks (PAN, Aadhaar OTP, penny drop, eSign, bank statement, payment): **Core** (contract and simulator).
- Applicant identity before an agent exists (mobile OTP, resumable session, token), uploads and rate limits: **BFF** `/sdk/onboarding/v1/*`.
- Case queue, assignment, review workflow, reports and CRM views: **admin-api** (reads and writes Core over mTLS).

Partner services stay simulated until the Java team names them.
