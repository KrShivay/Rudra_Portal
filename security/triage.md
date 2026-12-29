# ZAP baseline and finding triage

Run `pnpm sec:baseline` after the local deploy is ready and the `zaproxy/zap-stable:latest` image is available in Colima. The runner uses the locally resolved image ID and records it in `run.txt` next to `zap.log`, the HTML report, JSON and SARIF. Reports live in gitignored `security/results/<timestamp>-baseline-<suffix>/` directories. `HTTPS_PORT` defaults to `8443` and `SEC_ZAP_DIAL_ADDRESS` defaults to the Lima host loopback address `192.168.5.2` used by the [load runner](../load/README.md). ZAP accepts the local certificate for upstream requests. Assess certificate trust separately with the deployment CA.

`SEC_ZAP_MAX_SECONDS` sets the container timeout (default 1800 seconds for baseline, 4800 for each active run).

The baseline covers the portal, dashboard, credit, recharge, BBPS, DMT, AePS, settlement and admin web origins on `*.v2.localhost`. It checks the portal's `config.json` and both APIs' `/healthz`, `/readyz`, and unauthenticated `/portal/auth/v1/me` and `/admin/auth/v1/me`. Each origin has a bounded traditional spider crawl with form processing, POST submissions and cookie acceptance disabled. It samples public responses. Client-rendered paths and successful authenticated flows require separate evidence.

A ZAP exit status of `0` means the plan completed without reported job problems. `2` indicates a warning. Check `zap.log` for mismatched response statuses, connection issues and unfinished passive processing before triaging. Investigate other nonzero statuses as run failures. The runner checks that all three reports were written on completion. Review alerts even when the run exits `0`. [ZAP Automation Framework exit values](https://www.zaproxy.org/docs/automate/automation-framework/#exit-value)

## Authenticated active scan

Run `pnpm sec:active` only against the owner's local deploy (`*.v2.localhost`, fictional fixture data). `security/zap/login.mjs` signs in the `ready` fixture agent (PIN second factor) and the fixture `admin@backoffice.example` staff user, refuses any origin outside `*.v2.localhost`, and writes the cookies to gitignored `security/results/session.json`. [api-active.yaml](zap/api-active.yaml) imports both OpenAPI contracts anonymously first, then injects the session cookies and CSRF headers and actively scans the BFF and staff API (two threads, 250 ms delay, 15 minutes per API). Reports are `active.html`, `active.json` and `active.sarif.json` in `security/results/<timestamp>-active-<suffix>/`.

`pnpm sec:active` runs `security/run.sh active` nine times. The first four are `api` (agent), `admin` and `manager` (staff; the manager can read credit requests, support tickets and IIBF certificates) and `sales` (Sales web as a zonal head). Each run signs in afresh, because an idle session ends after 15 minutes. It gets up to 60 minutes and each rule up to 10. The run fails when the session is not alive at the start and the end. The runner fails when a time limit cuts a rule; `zap-internal.log` lists every rule with its request count. Timing checks for databases we do not use are off.

The other five are `kyc` (KYC manager), `app` (agent app), `field` (Sales app), `sdk` (a partner client made for the run and switched off after it, plus the partner routes signed out) and `onboarding` (a new fictional applicant). [surface-plan.mjs](zap/surface-plan.mjs) builds their plan from the contract: every read, and only the read-like writes listed in that file. App and field tokens last 10 minutes, so `login.mjs` keeps running and replaces the token every 5 minutes. Run `node --test security/zap/*.test.mjs` after a contract change.

Fixture sessions are revoked by `deploy/local/fixtures.sh --reset`, and active attacks can lock or change fixture data. Run the scan when the owner is not reviewing and no e2e run is active.

Excluded from active attack (the anonymous import is their only traffic):

- Both APIs: logout, login and `/2fa/*`, password change, bootstrap.
- BFF: PIN and TPIN change and setup, `/recovery/*`, `/me/sessions/revoke`, push tokens, `POST /transactions` and the SSE `/transactions/events`, DMT writes and quote, settlement accounts, quote and slips, `/aeps/authenticate` and `/aeps/intents*`, credit slips, requests, edit (`PATCH /portal/credit/v1/requests/{id}`, which shares its path with `GET`) and cancellation, CMS/PG/network/UPI/devices/insurance/subagents/KYC/profile-terms writes, and non-portal auth/transactions/push/inbound-SMS routes.
- Staff API: `/users`, `/employees`, `/roles`, `/settings`, `/incidents/*`, `/downloads*`, `/services/*`, `/hierarchy/*`, `/iibf/certificates/{agentId}/decision`, `/kyc/cases/*`, agent creation and every `/agents/{id}/...` action, credit accounts, credit decision, slip-url and slip view, banner and notice writes.

Reads such as `GET /portal/transactions/v1/transactions/{id}`, `/portal/wallet/v1/wallet`, `/portal/reports/v1/reports`, `/portal/dashboard/v1/home`, `/admin/agents/v1/{id}` and the admin credit request reads stay in scope. Exclusions match paths, not methods, so a path shared by a read and a write is excluded for both. (`POST /portal/dmt/v1/senders/lookup` replaced the old `GET /dmt/senders/{mobile}` route; the stale `/portal/dmt/v1/senders/[^/]+/(?:verify|kyc|beneficiaries).*` exclusion was removed.)

`security/zap/login.mjs` uses the AUTH-3 test-inbox helpers (`readCaptchaAnswer`/`closeTestInbox` from `load/test-inbox.mjs`), `writeHeaders`/`loginBody` from `load/auth.mjs`, and accepts terms when `termsAccepted === false`. [x-geo-sender.js](zap/x-geo-sender.js) is loaded as a ZAP `httpsender` script after the anonymous OpenAPI imports so active BFF requests carry a fresh `X-Geo` timestamp inside `LOCATION_MAX_AGE_SECONDS` (default 300 s). Confirm the `ECMAScript : Graal.js` engine name on the next `pnpm sec:active` run (no scan was executed when updating these files). Run `node --test security/zap/api-active.test.mjs` to check that every exclusion matches the OpenAPI contracts.

## Routes outside baseline coverage

The baseline allows only the three GET endpoints listed above on each API. The following inventory identifies sensitive route families from the [BFF contract](../contracts/bff-api/openapi.json) and [staff contract](../contracts/admin-api/openapi.json) after the 24 Dec 2026 move to `/{surface}/{domain}/v1`. Collect passive evidence from normal functional tests or an authorized manual session and redact it before sharing.

| Area                                  | Sensitive routes (`/{surface}/{domain}/v1`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Agent authentication and recovery     | `POST /portal/auth/v1/login`, `/logout`, `/2fa/otp`, `/2fa/otp/verify`, `/2fa/pin/verify`, `/password/change`, `/pin/setup`, `/pin/change`, `/tpin/setup`, `/tpin/change`, `/tpin/change/otp`, `/me/sessions/revoke`, and password/PIN issue, verify and reset under `/portal/auth/v1/recovery/`.                                                                                                                                                                                                                                                                                                                                                                                          |
| Agent money and related writes        | `POST /portal/transactions/v1/transactions` covers recharge, BBPS, DMT, settlement and AePS money creation (SSE: `GET /portal/transactions/v1/transactions/events`). Credit writes include `POST /portal/credit/v1/slips`, `/portal/credit/v1/requests`, `PATCH /portal/credit/v1/requests/{id}` and `POST /portal/credit/v1/requests/{id}/cancel`. State-changing routes also include `POST /portal/aeps/v1/authenticate`, `/portal/aeps/v1/intents`, `/portal/aeps/v1/intents/{intentId}/proofs`, DMT sender/KYC/beneficiary/quote writes under `/portal/dmt/v1/`, settlement account/quote/slip writes under `/portal/settlement/v1/`, and `POST`/`DELETE /portal/push/v1/push-tokens`. |
| Staff authentication and provisioning | `POST /admin/auth/v1/login`, `/logout`, `/password/change`, `/bootstrap`, and staff creation and updates under `/admin/users/v1`, `PATCH /admin/users/v1/{id}`, `POST /admin/users/v1/{id}/password/reset`. Agent management under `/admin/agents/v1`: `POST /admin/agents/v1`, `POST /admin/agents/v1/{id}/activate`, `suspend`, `restore`, `app-device/revoke`, `integrity-exemption`, `integrity-exemption/revoke`, `factors/pin/reset`, `factors/tpin/reset`, `password/reset`, `money-cooldown/clear`, and `PUT /admin/agents/v1/{id}/entitlements` and `/proofs`.                                                                                                                    |
| Staff financial and content changes   | `POST /admin/credit/v1/requests/{id}/decision`, `POST /admin/credit/v1/requests/{id}/slip-url`, `POST /admin/credit/v1/slips/view`, `POST /admin/credit/v1/accounts`, `PATCH /admin/credit/v1/accounts/{id}`, and banner and notice writes under `/admin/banners/v1` (`/{id}`) and `/admin/notices/v1` (`/{id}`).                                                                                                                                                                                                                                                                                                                                                                          |

## Finding record

Copy one record per distinct finding into the review tracker. Group repeated alerts only when their root cause and remediation match.

| Field          | Record                                                                                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run            | UTC timestamp, deployed release, image ID and report path.                                                                                                                                                                                              |
| Alert          | ZAP rule ID and title, origin, method, route, and reported risk and confidence.                                                                                                                                                                         |
| Evidence       | Redacted response detail, relevant source or deployed config, and observed impact.                                                                                                                                                                      |
| Classification | Pending verification, True positive or False positive. Explain what confirms or disproves the alert.                                                                                                                                                    |
| Severity       | Critical for immediate widespread compromise, High for significant account or financial impact, Medium for a meaningful exposure with constraints, Low for limited impact and Informational for observations. Explain any adjustment from scanner risk. |
| Owner decision | Fix, accept risk or request evidence. Record the owner, ticket or acceptance reference, and review date.                                                                                                                                                |
| Closure        | Record the verified fix and retest result, or the accepted risk and expiry.                                                                                                                                                                             |

## Baseline findings from 29 December 2026

Run on release `20261229T105209Z`, all web origins and both APIs. No high finding. Same accepted and informational items as below, plus:

- **Medium · CSP: Wildcard Directive (portal and admin).** `font-src` allows any `https:` host. Accepted: a tenant brand may load its own font from any HTTPS address (`packages/ui/src/brand.ts`). Fonts cannot run code. Narrow it to one font host if brands move to files we serve.
- `/portal/auth/v1/me` without a location answers 428 before 401; the plan now expects 428.

## Active scan of 29 December 2026

Run on the local release of 29 Dec 17:04 (commit 887a425b), low strength, medium threshold. Every run stayed signed in from start to end, no rule was cut, and no server answered 5xx.

| Run        | Account    | Requests answered | Findings                    |
| ---------- | ---------- | ----------------- | --------------------------- |
| Portal API | `ready`    | about 15,000      | none                        |
| Staff API  | admin      | about 5,000       | none                        |
| Staff API  | manager    | about 11,000      | none                        |
| Sales web  | zonal head | about 17,000      | 1 low, fixed (`sales.conf`) |
| Agent app  | app agent  | about 26,000      | none                        |
| SDK routes | partner    | about 3,200       | none                        |
| Onboarding | applicant  | about 5,200       | none                        |
| KYC portal | manager    | about 4,600       | none                        |
| Field API  | employee   | about 12,500      | none                        |

- **Low · Strict-Transport-Security sent twice (Sales web).** nginx and the BFF both sent it, and browsers read only the first. nginx now hides the BFF's copy of every header it sets itself. Checked by `deploy/tests/nginx-headers.test.mjs`.
- Informational alerts only besides that: User Agent Fuzzer and cache headers.
- The admin and manager roles see different routes, so both are needed.
- Not tested: Log4Shell (needs an outside callback service; our servers do not run Java), the excluded paths above. The KYC manager may not open the officers' queue, so its handlers behind that check were only tested for refusal. `/partner` was reached only without its key.
- Two earlier runs that day do not count: one hit a time cap, one never sent its session cookie. The runner now fails in both cases.

## Baseline findings from 21 November 2026 (pre-route-move)

> These runs (`20261120T*` and `20261121T*`; raw files deleted on 29 December 2026) were made **before** the 24 Dec 2026 move to `/{surface}/{domain}/v1` and before AUTH-3, AUTH-4, TNC-1 and mandatory `X-Geo`.

- **Medium · CSP: style-src unsafe-inline (portal and admin).** Accepted because MUI uses Emotion to inject styles at runtime. Revisit when both apps can use a nonce-based Emotion cache.
- **Informational · Re-examine Cache-control Directives.** Review cache behavior against each affected response's intended policy.
- **Informational · Modern Web Application.** Record as a coverage observation. Deployed browser tests provide evidence for client-rendered paths.

## Known false positives

[rules.tsv](zap/rules.tsv) is an owner-reviewed triage register with no entries until a finding has been validated. A rule applies only to the exact origin, method, path and evidence match recorded in its row. Add the justification, approving owner and next review date. Recheck matches when the image or deployment changes. Keep accepted risks in the finding record and preserve every alert in the raw reports.
