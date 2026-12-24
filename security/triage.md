# ZAP baseline and finding triage

Run `pnpm sec:baseline` after the local deploy is ready and the `zaproxy/zap-stable:latest` image is available in Colima. The runner uses the locally resolved image ID and records it in `run.txt` next to `zap.log`, the HTML report, JSON and SARIF. Reports live in gitignored `security/results/<timestamp>-baseline-<suffix>/` directories. `HTTPS_PORT` defaults to `8443` and `SEC_ZAP_DIAL_ADDRESS` defaults to the Lima host loopback address `192.168.5.2` used by the [load runner](../load/README.md). ZAP accepts the local certificate for upstream requests. Assess certificate trust separately with the deployment CA.

`SEC_ZAP_MAX_SECONDS` sets the container timeout (default 1800 seconds for baseline, 5400 for active).

The baseline covers the portal, dashboard, credit, recharge, BBPS, DMT, AePS, settlement and admin web origins on `*.v2.localhost`. It checks the portal's `config.json` and both APIs' `/healthz`, `/readyz`, and unauthenticated `/portal/auth/v1/me` and `/admin/auth/v1/me`. Each origin has a bounded traditional spider crawl with form processing, POST submissions and cookie acceptance disabled. It samples public responses. Client-rendered paths and successful authenticated flows require separate evidence.

A ZAP exit status of `0` means the plan completed without reported job problems. `2` indicates a warning. Check `zap.log` for mismatched response statuses, connection issues and unfinished passive processing before triaging. Investigate other nonzero statuses as run failures. The runner checks that all three reports were written on completion. Review alerts even when the run exits `0`. [ZAP Automation Framework exit values](https://www.zaproxy.org/docs/automate/automation-framework/#exit-value)

## Authenticated active scan

Run `pnpm sec:active` only against the owner's local deploy (`*.v2.localhost`, fictional fixture data). `security/zap/login.mjs` signs in the `ready` fixture agent (PIN second factor) and the fixture `admin@backoffice.example` staff user, refuses any origin outside `*.v2.localhost`, and writes the cookies to gitignored `security/results/session.json`. [api-active.yaml](zap/api-active.yaml) imports both OpenAPI contracts anonymously first, then injects the session cookies and CSRF headers and actively scans the BFF and staff API (two threads, 250 ms delay, 15 minutes per API). Reports are `active.html`, `active.json` and `active.sarif.json` in `security/results/<timestamp>-active-<suffix>/`.

Fixture sessions are revoked by `deploy/local/fixtures.sh --reset`, and active attacks can lock or change fixture data. Run the scan when the owner is not reviewing and no e2e run is active.

Excluded from active attack (the anonymous import is their only traffic):

- Both APIs: logout, login and `/2fa/*`, password change, bootstrap.
- BFF: PIN and TPIN change and setup, `/recovery/*`, push tokens, `POST /transactions` and the SSE `/transactions/events`, DMT writes and quote, settlement accounts and quote, `/aeps/authenticate`, credit slips, requests and cancellation.
- Staff API: `/users`, agent creation and every `/agents/{id}/...` action, credit accounts, credit decision and slip-url, banner and notice writes.

Reads such as `GET /transactions/{id}`, `/wallet`, `/reports`, `/home`, `/dmt/senders/{mobile}`, `/agents/{id}` and the credit request reads stay in scope. Exclusions match paths, not methods, so a path shared by a read and a write is excluded for both.

## Routes outside baseline coverage

The baseline allows only the three GET endpoints listed above on each API. The following inventory identifies sensitive route families from the [BFF contract](../contracts/bff-api/openapi.json) and [staff contract](../contracts/admin-api/openapi.json). Paths below are relative to `/v1`. Collect passive evidence from normal functional tests or an authorized manual session and redact it before sharing.

| Area                                  | Sensitive routes                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agent authentication and recovery     | `POST /login`, `/logout`, `/2fa/otp`, `/2fa/otp/verify`, `/2fa/pin/verify`, `/password/change`, `/pin/setup`, `/pin/change`, `/tpin/setup`, `/tpin/change`, `/tpin/change/otp`, and password/PIN issue, verify and reset under `/recovery/`.                                                                                                                                                            |
| Agent money and related writes        | `POST /transactions` covers recharge, BBPS, DMT, settlement and AePS money creation. Credit writes include `POST /credit/slips`, `/credit/requests` and `/credit/requests/{id}/cancel`. State-changing routes also include `/aeps/authenticate`, DMT sender registration, verification, KYC and beneficiary writes, settlement account creation and deletion, and push token registration and deletion. |
| Staff authentication and provisioning | `POST /login`, `/logout`, `/password/change`, `/bootstrap`, and staff creation and updates under `/users`. Agent management includes `/agents`, `/agents/{id}/activate`, `/entitlements`, `/factors/pin/reset`, `/factors/tpin/reset`, `/password/reset`, `/money-cooldown/clear` and `/proofs` on the corresponding agent route.                                                                       |
| Staff financial and content changes   | `POST /credit/requests/{id}/decision`, credit account creation and updates, credit slip grant issuance and retrieval, and banner and notice creation, update and deletion.                                                                                                                                                                                                                              |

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

## Baseline findings from 21 November 2026

- **Medium · CSP: style-src unsafe-inline (portal and admin).** Accepted because MUI uses Emotion to inject styles at runtime. Revisit when both apps can use a nonce-based Emotion cache.
- **Informational · Re-examine Cache-control Directives.** Review cache behavior against each affected response's intended policy.
- **Informational · Modern Web Application.** Record as a coverage observation. Deployed browser tests provide evidence for client-rendered paths.

## Known false positives

[rules.tsv](zap/rules.tsv) is an owner-reviewed triage register with no entries until a finding has been validated. A rule applies only to the exact origin, method, path and evidence match recorded in its row. Add the justification, approving owner and next review date. Recheck matches when the image or deployment changes. Keep accepted risks in the finding record and preserve every alert in the raw reports.
