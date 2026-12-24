# BFF platform, authentication and service APIs

Use Node 22 (`nvm use` inside `bff/`) and the root pnpm version.

```sh
cp bff/.env.example bff/.env
docker compose -f docker-compose.dev.yml up -d
pnpm --filter @rd/bff db:migrate
pnpm bff:dev
curl http://127.0.0.1:3001/readyz
```

Run the worker separately with `pnpm --filter @rd/bff worker:dev`. Its `outbox`
processor intentionally does no business work yet; its `push` worker resolves
current tokens and invokes the fake sender. API startup checks both
dependencies. `/healthz` checks the process; `/readyz` checks Postgres and Redis.
Redis must use `maxmemory-policy noeviction` for BullMQ. At maxmemory, session,
rate-limit and queue writes fail instead of silently evicting keys. Monitor and
alert on Redis memory usage; the existing ops RedisCommandErrors alert reports
command failures.
`/metrics` exposes bounded route labels. Restrict access at the reverse proxy.
The `/portal/{domain}/v1` API serves authentication, home, wallet, reports and agent services.
See the [generated OpenAPI contract](../contracts/bff-api/openapi.json) for routes.

`pnpm verify:v2` runs strict types, ESLint and Vitest. Container tests use
Postgres 16 and Redis 7 and explicitly skip only when no container runtime can
be reached. Once a runtime is found, container startup or test failures fail
the suite. `pnpm --filter @rd/bff openapi` regenerates
`contracts/bff-api/openapi.json` without live infrastructure. Large shared schemas are
registered in `src/platform/openapi.ts` and emitted once as `$ref` components; the client
generator inlines them.

`pnpm --filter @rd/bff build` emits the separate `start` and `worker` entries.
Production environment variables are supplied by the process manager. `.env`
loading is explicit for development and migration commands.

| Environment variable | Purpose                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| `LOG_FILE`           | Optional absolute path for structured server logs. Leave unset to write to stdout. Use one path per process. |
| `LOG_FILE_MAX_BYTES` | Rotate before the next record would exceed this size. Default 50 MiB. Valid range 1 byte to 1 GiB.           |
| `LOG_FILE_KEEP`      | Number of rotated files to keep. Default 5. Valid range 1 to 100.                                            |

Migrations are forward-only SQL. `db:generate` uses drizzle-kit; review generated
SQL before running `db:migrate`. The initial migration includes custom SQL for
monthly audit partitions and append-only triggers (Drizzle does not model those).
The snapshot models the parent columns, not partition administration. Do not
replace the reviewed migration with an unmodified generated table definition.

Local Compose uses one development database owner. Production must use a separate
migrator owner and an application role granted only `SELECT, INSERT` on
`audit_log`, plus required outbox access. Do not grant table ownership, DDL or
`TRUNCATE` to the application role. Partition maintenance runs daily as migrator through
`audit-partitions.timer` (see deploy/RUNBOOK.md), provisioning the current and
three future UTC months. The append-only default partition accepts uncovered
timestamps if maintenance is missed; fallback rows stay in place and maintenance
skips occupied months rather than moving/deleting audit evidence. Monitor timer
failures and rows in `audit_log_default`.
Retention and archival remain a section 11 compliance decision.

Compose credentials and `.env.example` secrets are fake development values.
`DATA_KEY_V1` is a 32-byte hex key; `SESSION_PEPPER` is the V1 pepper (at least 32 characters). Log structured non-sensitive fields only;
the logger masks mobile/account fields and omits request bodies, URLs and headers.

Generic denial auditing is capped across API instances at `AUDIT_DENIED_MAX`
rows per minute (100 by default). 429s and cookie-free anonymous `/me` 401s are
omitted. Redis failure suppresses generic denial auditing; successful auth still
requires its durable audit. The global limiter runs before CSRF validation. Exact-origin CORS exposes
`Retry-After` and `X-Request-ID`, including on 429/503 responses.

Login and factor verification charge only failed proofs, never successful factor
entries. Defaults per 900s: login 10/mobile, 600/IP; factors 10/agent,
600/IP (`FACTOR_AGENT_LIMIT`, `FACTOR_IP_LIMIT`). Captcha/SMS issuance retains
request-count limits and resend cooldowns. Global API requests allow 3000/IP/minute,
provisionally sized for 100 agents at 30 requests/minute behind one NAT. These are
configurable starting values, pending the traffic/load measurements in plan item 2.

Password lockout and the separate PIN/TPIN locks are documented under P3a.1 below.
Agents with a locked PIN can still sign in with SMS OTP.

Recovery SMS additionally allows `RECOVERY_SMS_DAILY_LIMIT=5` issuances per
number per 24 hours from the first issuance, across password/PIN purposes, IPs and
sessions. Missing accounts consume identical budgets; invalid captchas and resend
cooldown failures do not spend the daily allowance.

`GET /portal/auth/v1/me` never clears cookies on 401: a response for an old rotated session
must not erase the browser's newer session. The client handles expiry; explicit
logout still clears the cookie.

Password reset checks the current web PIN or TPIN and PAN or date of birth after OTP verification.
A failed proof spends the shared factor budgets and the recovery flow’s attempt budget. See the recovery steps below.

## Authentication foundation (P1 baseline)

For current agent factor and recovery rules, see P3a below.

Read [the threat model](../docs/THREAT_MODEL_AUTH.md) first. Routes use plain
resources and RFC 9457 errors. `GET /portal/auth/v1/captcha` returns `{id, challenge,
expiresIn}` (300s by default); `POST /portal/auth/v1/login` accepts `{mobile, password, captcha: {id,
answer}}`. Captcha is consumed even for wrong answers or failed passwords.
Arithmetic captcha is replaceable through `CaptchaProvider`; production bot
resistance still requires evaluation. `GET /portal/auth/v1/me` returns profile, role and
explicit entitlements. `POST /portal/auth/v1/logout` revokes the server session and clears
its cookie; it is idempotent even without a session. Optional `{deviceId}` in the
logout body removes that agent's push registration for the current browser.
This is smaller than introducing a device cookie and preserves empty-body callers.

All writes require exact `Origin: <PORTAL_ORIGIN>` and
`X-Requested-With: portal` (shared with the browser client).
CORS allows only that origin with credentials. The browser must use
`credentials: include`; the API-only `__Host-sid` is always Secure, HttpOnly,
SameSite=Lax, Path=/, without Domain. Use local HTTPS for browser auth testing;
HTTP fastify.inject tests still verify Secure cookies.

Session IDs have 256 bits of randomness. Redis stores only SHA-256(ID + pepper)
keys with a version, sliding idle TTL and an absolute deadline. Login revokes
the supplied prior ID; `createSessionStore.rotate` is the required integration
point for future privilege/factor changes and preserves the absolute deadline.
`pending_2fa` returns 403 TWO_FACTOR_REQUIRED and cannot access /me. Successful
factor verification rotates the session and records `mfaAt`. The session
guard enforces current agent status and credential generation. Redis loss safely expires sessions.
The per-agent sorted session index stores hashed keys, prunes expired entries and
expires after the maximum session lifetime. Recovery revokes all indexed sessions;
durable credential generations reject late sessions created during a reset race.
Public session enumeration and manual revoke-all remain future work.

Unknown, wrong-password, locked and inactive accounts return the same 401
`INVALID_CREDENTIALS`. A correct back-office temporary password at or past its
expiry returns 401 `TEMPORARY_PASSWORD_EXPIRED` and audits the denial as
`temporary_expired`. Internal audit reasons also include `ACCOUNT_LOCKED` and
`ACCOUNT_DISABLED`. Argon2id dummy verification covers missing accounts. Lockout
uses row locks and committed failed_count/locked_until updates. Every auth event
including request validation, CSRF, origin, rate and expiry denial is audited.
Anonymous GET /portal/auth/v1/me 401s are excluded; password rejection and pending-factor
login outcomes each retain one service audit, without a second generic denial.
CSRF and denial auditing use matched route paths, including encoded URLs;
unmatched writes also require the Origin/header check.
Audit failure fails the request; mobile is masked and no password, challenge
answer, cookie or session ID is logged. Login has a 1024-character password cap
for resource bounds; login does not impose enrollment complexity rules.

New runtime keys (all are in the [deployment inventory](../deploy/secrets/README.md)):

- `SESSION_PEPPER_V2`, `DATA_KEY_V2`: optional second keys (blank disables that version).
- `SESSION_PEPPER_CURRENT_VERSION`, `DATA_KEY_CURRENT_VERSION`: 1 or 2; selected
  key must be present. V1 keys may be blank only after switching to V2.
- `SESSION_IDLE_SECONDS`: positive, at most 900 (default 900).
- `SESSION_ABSOLUTE_SECONDS`: 28800–43200 (default 36000).
- `AUTH_IP_LIMIT`, `AUTH_MOBILE_LIMIT`, `AUTH_WINDOW_SECONDS`: 600, 10, 900 by default;
  Redis fixed-window counters are shared across instances; 429 includes Retry-After.
- `AUTH_LOCK_THRESHOLD`, `AUTH_LOCK_SECONDS`: 5 and 900 by default.

The keyring reads both configured versions, writes only current, and encrypts
future sensitive data using AES-256-GCM with version-bound AAD. Session lookup
uses both pepper versions without storing raw IDs. Follow the overlap/retirement
steps in [the runbook](../deploy/RUNBOOK.md); key replacement in place is unsafe.

`pnpm --filter @rd/bff db:seed` inserts three fictional agents (active, 2FA-required,
suspended) with synthetic numbers `9000000001`–`9000000003` and the explicitly fake
password `Fake-development-only!42`. It requires NODE_ENV=development, rejects
production before connecting, and never runs on startup or migration. It skips
existing numbers rather than overwriting credentials. Use only a disposable dev DB.
The forward-only 0001 migration adds identity and entitlement tables; review found
only additive DDL, FK/unique/check constraints and an agent-device index, no data
rewrite or changes to the append-only audit parent/partitions. Production app-role
grants must include SELECT on identity/entitlements/factors and SELECT/UPDATE on
credentials; provisioning/seed uses a separate authorized identity writer.

The `@rd/server-kit` workspace package shares password hashing and policy, rotating log files, and graceful shutdown with the admin API.

Dependencies: exact `@node-rs/argon2@2.2.2` provides Argon2id with prebuilt native
platform packages, no install/build script allowance; exact `@fastify/cookie@11.0.2`
parses/serializes cookies for Fastify 5. Existing allowBuilds policy is unchanged.

## P2 money path and Core simulator

The BFF reaches Core through `createHttpCoreClient`
(bff/src/core/http-client.ts): per-call timeouts (8 s create, 3 s reads), a per-service
bulkhead, an in-house circuit breaker per service, GET-only single retry, and
`bff_core_*` metrics. The contract lives in bff/src/core/contract (zod, source of truth);
`pnpm core:generate` writes contracts/core-api/openapi.json and `pnpm core:check` (also a
spec) fails when it is stale. The Java-facing description is docs/CORE_CONTRACT.md.

| Environment variable | Purpose                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `CORE_BASE_URL`      | Core endpoint. Defaults to `http://127.0.0.1:3201` for the local simulator. Requires HTTPS when `DEPLOY_ENV=production`. |
| `CORE_TLS_CA_FILE`   | Path to the PEM CA bundle that the BFF uses to verify Core's server certificate. Required in production.                 |
| `CORE_TLS_CERT_FILE` | Path to the BFF's PEM client certificate chain. Required in production.                                                  |
| `CORE_TLS_KEY_FILE`  | Path to the BFF's PEM client private key. Required in production.                                                        |

Set `HOSTED_PROVIDERS` (JSON object keyed by `aadhaarWallet`, `esign`, and `pg`)
to configure `allowedOrigins` (exact HTTPS origins), optional `openInBrowser`
(default `false`), and `returnPath`. When unset, production enforces HTTPS-only
while local and test default onboarding to `https://onboarding.example` and
allow any PG origin. `PG_REDIRECT_ORIGINS` and `ONBOARDING_REDIRECT_ORIGINS`
are deprecated fallbacks for one release (logged as warnings at startup).

For HTTPS in local or test, set the client certificate and key to enable mTLS.
If the CA file is omitted, the client uses Node's default trust store. The API and
worker read the files when they start. Restart both after rotating the files.

The simulator is a separate process in this package (`src/simulator.ts`, loopback 3201) with
its own database (`coresim`; the BFF role has no access). It refuses DEPLOY_ENV=production.
Development: `docker compose -f docker-compose.dev.yml up -d` starts `coresim-postgres` on
127.0.0.1:55433; copy `.env.simulator.example` to `.env.simulator`, then
`pnpm --filter @rd/bff sim:migrate` and `pnpm --filter @rd/bff simulator:dev`. Scenarios:
amount triggers (paise part 11–17, see core/contract/simulator-control.ts) or the `/_sim`
control routes. `spec/core-contract.spec.ts` is the HTTP contract suite; set
`CORE_CONTRACT_BASE_URL` (and optionally `CORE_CONTRACT_AGENT_ID`) to run it against another
implementation.

Routes: `POST /portal/transactions/v1/transactions` (Idempotency-Key UUID header; order: CSRF/Origin, session,
per-agent money limit, entitlement, money cooldown, TPIN, then the service; see P3a.1 below), `GET
/portal/transactions/v1/transactions/{id}`, `GET /portal/transactions/v1/transactions/events` (SSE), `GET /portal/wallet/v1/wallet`, `GET
/portal/wallet/v1/wallet/statement`. The service writes the BFF row, idempotency record and audit row in
one Postgres transaction before calling Core (migration 0006). Outcomes: Core 503/unreachable
→ 503 with Retry-After and the key is released; Core 4xx → `failed` CORE_REJECTED; timeout
or 5xx → stays `pending`. The worker follows pending transactions (`txn-status` queue with
TXN_STATUS_DELAYS_MS, a 30 s durable sweep) and reads the Core change feed every
TXN_FEED_INTERVAL_MS, which is how reversals arrive. Changes fan out by Redis pub/sub
`txn:<agent>` to SSE streams. SSE checks the session on each heartbeat without extending the
idle timeout and closes when the session ends or rotates (login factors and PIN/TPIN setup rotate it): clients must
reconnect and refetch after a rotation.

On money submits, Redis failures in session, rate-limit, TPIN and first-use lock checks
return 503 before the request is sent. After a durable reservation, Redis cleanup and
notifications cannot replace the recorded outcome. Transaction status is recovered from
Postgres and Core, and direct Core submits replay a confirmed response for the same
Idempotency-Key. A 500 `OUTCOME_UNKNOWN` means the payment may have been processed and
the agent should check its status before submitting again.

SMS is now queued: the API encrypts `{mobile, code, challengeId}` with the data keyring into
the `sms` queue and the worker delivers (fake sender, or the test inbox with test auth). The
test-inbox tool and `deploy:local:otp` wait up to 10 s for delivery. Redis keys and queues use
the `bff:<DEPLOY_ENV>:` prefix (was NODE_ENV).

### Onboarding email delivery

The API seals onboarding email OTP jobs with the data keyring and enqueues them in
`email`. The worker sends through SMTP, retries failures with backoff and drops
expired jobs. Delivery logs omit recipient addresses and codes. Both local
stacks capture mail in Mailpit: dev compose on SMTP 1025 with the
[inbox](http://127.0.0.1:8025); the local deploy on SMTP 51025 with the
[inbox](http://127.0.0.1:58025).

### Service reports

`GET /portal/reports/v1/reports` (`listReport`) returns an active agent's own history, including
services whose entitlement was disabled. Supply `service` (`recharge`, `bbps`,
`bc`, `settlement`, `aeps` or `credit`), `from` and `to` (inclusive IST dates in
`YYYY-MM-DD`, up to 31 days). Optionally pass `state` (`pending`, `success`,
`failed` or `reversed`) and `limit` (10, 25 or 50, default 25).
Credit reports filtered to `reversed` return an empty page.

The response contains `service`, `items` and `nextCursor`. Rows are sorted by
creation time and then ID, both descending. Pass `nextCursor` as `cursor` with
the same filters for the next page. A null cursor marks the last page.

All amounts are in paise. For DMT transfers, `amount` excludes the fee and
`total` includes it. Receipt columns are optional, so rows without receipts
still appear. Reports show full mobile, account and consumer numbers and UTRs
where stored. Older recharge receipts with no full number show the last four
characters, and older BBPS receipts with no full parameters show the first
masked value. The credit company account shows the bank name and the last four
digits. AePS reports omit Aadhaar fields.

### Settlement

The `settlement` entitlement enables `/portal/settlement/v1/accounts`, `/portal/settlement/v1/quote`
and `/portal/settlement/v1/ifsc/{ifsc}`. Get a verification quote, then submit a
TPIN-confirmed `settlement` transaction with `details.kind = "verify"`. Read
`verifiedName` and `verificationRef` from the successful transaction's
`settlementReceipt`. POST the reference, account number and IFSC to add the
account. Core permits three active accounts per agent and imposes a 24-hour
payout cooldown after add. DELETE accepts a JSON TPIN and UUID Idempotency-Key.

To pay out, quote the transfer amount and mode for an eligible account. Submit
the quote's `total` as the transaction amount, with `details.kind = "payout"`,
`accountId`, `mode` and `quoteRef`. An invalid or expired quote requires a new
quote. An idempotent replay with the same key can retrieve the original
transaction after quote expiry. Transaction detail and settlement reports use
sealed snapshots of account numbers with a masked fallback for accounts
created outside the BFF. Settlement reports expose `amount`, `fee`, `gst`,
`total` and the bank reference or UTR.

Optional paise limits are documented in `.env.example`. The BFF applies the
per-mode amount range and displays current-day usage in IST from pending and
successful payouts. Core enforces the daily cap and returns `LIMIT_EXCEEDED`
as a failed transaction. Use the API client's `deleteSettlementAccount` thunk
to keep the TPIN out of Redux actions and state.

### UPI QR cash withdrawal

The `upi` entitlement enables `/portal/upi/v1/limits`, `/portal/upi/v1/quote`, `/portal/upi/v1/collections`
(list, create), `/portal/upi/v1/collections/{id}` and `/portal/upi/v1/collections/{id}/cancel`. They
pass through to Core (draft.14; see [CORE_CONTRACT](../docs/CORE_CONTRACT.md#upi-qr-cash-withdrawal)),
which owns the collection, limits, fee and the wallet credit. Money comes in, so there is
no TPIN (as for wallet top-up); the other setup steps still block writes. Create takes a
UUID `Idempotency-Key` that the BFF maps to a stored Core `clientRef`: an identical retry
replays the same QR, a changed body is `409 IDEMPOTENCY_CONFLICT`, and a Core rejection
frees the key. The customer consent must be `true`. The portal polls the collection for the
status. Audit rows hold the collection ID and amounts, never the customer mobile number.
Collections are not BFF transactions: they do not appear in `/portal/reports/v1/reports`; the history is
Core's list. Writes share the money rate limit per agent, reads allow 240 a minute.

### Card payments (PG)

Grant the agent the `pg` entitlement and open `/pg`. The BFF uses its configured
`PORTAL_ORIGIN` to build the return URL. It validates payment session and
beneficiary status changes with TPIN. The simulator serves the hosted page on its
loopback origin, uses OTP `123456` for beneficiary verification, and picks the
outcome from the whole-rupee amount suffix. Use ₹500 for success, ₹501 for a decline,
₹502 for pending then success, and ₹503 for a ten-second expiry. Wallet collections
post the net amount to the statement. Use the Today and Reports tabs to see both
wallet and direct-to-bank collections. See [Core contract](../docs/CORE_CONTRACT.md#card-payments).

### Cash collection (CMS)

The `cms` entitlement gates `/portal/cms/v1`. GET `/billers` supplies dynamic reference
fields. POST `/fetch` validates the selected biller's fields and returns the
applicable amount rule. POST `/quote` returns the fee and total debit. POST
`/payments` requires an `Idempotency-Key` and fresh TPIN on every attempt. The
audit contains the Core payment reference and total. GET `/payments` and
`/payments/:id` supply date-filtered reports and invoice details. Successful
debits appear under “Cash collection” in the statement.
See [Core draft.17](../docs/CORE_CONTRACT.md#cash-collection-cms) for simulator inputs.

### Network transfers

The `network` entitlement gates `/portal/network/v1`. Only `distributor` agents send:
POST `/members/search` lists the FOS sub-agents with consent state, POST `/lookup`
confirms an agent in another network, POST `/quote` returns the fee and total, and
POST `/transfers` requires an `Idempotency-Key` and a fresh TPIN on every attempt.
GET `/transfers` and `/transfers/:id` serve sent and received history and invoices.
GET and PUT `/consent` let an agent accept or withdraw credit from its distributor;
the audit stores the manager and terms version only. Both the sender debit and the
receiver credit appear in statements. See [Core draft.18](../docs/CORE_CONTRACT.md#network-transfers).

### Insurance renewals and LIC premiums

The `insurance` entitlement gates `/portal/insurance/v1`. Use POST
`/renewals/search` for the read-only renewal report. POST `/lic/fetch`
returns the payable premium and a fetch reference. POST `/lic/quote` returns
the service fee and total. POST `/lic/payments` takes the fetch reference,
accepted total, TPIN and an `Idempotency-Key` UUID. GET `/lic/payments` and
`/lic/payments/{id}` provide history and current status. Each submit checks
fresh TPIN. The request audit stores the Core reference and debit total.
A successful payment appears in the wallet statement as “LIC premium”.
See [Core draft.16](../docs/CORE_CONTRACT.md#insurance-renewals-and-lic-premiums)
for errors and simulator inputs.

## Onboarding applicant API (`/sdk/onboarding/v1`, P8 A2 and A5)

Serves the Android onboarding SDK before an agent exists, on top of the Core
draft.29 onboarding operations ([CORE_CONTRACT](../docs/CORE_CONTRACT.md#agent-onboarding-and-re-kyc),
approved [flow](../docs/p8-onboarding-flow.md)). Code: `src/modules/onboarding`
(`auth.ts` identity and tokens, `flow.ts` step rules and views, `routes.ts`).
Migrations 0033 and 0037 define `onboarding_bindings`, `onboarding_documents` and
the nullable keyed PAN lookup. Migration 0038 adds `onboarding_request_context`.
Migration 0039 adds its retention status and active-row index. The hourly
`onboarding-retention` worker marks context older than one calendar month as
`retention_expired` and leaves the rows available for audit and KYC review.
The app role can insert a row after each response, including before OTP and
when context is absent. Rows use the matched route template and Fastify's
trusted-proxy IP. Failed inserts are counted and logged without capture data.

Every SDK call may send the headers below. JSON requests may also send a
top-level `context` with the device, app, OS, network, and optional location
and English geocode. GETs and file uploads use headers. When both sources
provide Android ID, installation ID, coordinates, mock, or precision, the
values must agree. Device and location context is redacted in request logs.
User-entered free text and context use Latin script. BFF replies with
`422 VALIDATION_ERROR` and the field name for non-Latin text.

| Header          | Format                                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `X-Device-Id`   | Android ID, 1–64 letters, digits, underscores or hyphens                                                                                                       |
| `X-Install-Id`  | Installation UUID                                                                                                                                              |
| `X-App`         | `<package>@<versionName>+<versionCode>;sdk=<sdkVersion>`, up to 200 characters                                                                                 |
| `X-Device`      | `<manufacturer>;<model>`, percent-encode each part, up to 200 characters                                                                                       |
| `X-OS`          | `android;<release>;<apiLevel>`                                                                                                                                 |
| `X-Network`     | `<wifi\|cellular\|none\|other>;<carrier>`, percent-encode the carrier, which may be empty                                                                      |
| `X-Geo`         | `<lat>;<lon>;<accuracyM>;<fixEpochMs>;<mock>;<precision>`, six decimal places at most, integer accuracy, mock `0` or `1`, precision `precise` or `approximate` |
| `X-Geo-Address` | Percent-encoded formatted address, up to 500 characters after decoding                                                                                         |

`ONBOARDING_BLOCK_MOCK_LOCATION` defaults to `true`. Onboarding, resume and
re-KYC challenge responses and session-token responses include
`policy.blockMockLocation`. When enabled, a mock fix gets
`403 MOCK_LOCATION_BLOCKED` and an onboarding audit entry.

- **Identity.** `POST /sessions` takes mobile, PAN and locale (`en` or `hi`).
  It accepts and ignores the legacy `agentType` field. It always sends the SMS OTP
  to the supplied mobile and returns the same challenge shape. Only after
  `POST /sessions/{id}/otp/verify` does the BFF resolve the applicant's state.
  `new` returns an entry bearer token. `draft` returns an application and application
  token. `submitted` returns the reference and submission date. It also returns
  an application token when the pending review belongs to an application bound
  to the verified mobile. `rejected` opens or resumes the correction application
  and returns it with its token. `registered` requires no further onboarding.
  PAN ownership checks run after OTP and return `403 ONBOARDING_PAN_IN_USE` if
  the PAN belongs to a different mobile.
- **Separate entry routes.** `POST /rekyc-sessions` accepts mobile and an optional
  `sourceReviewId`. Without a review ID, verify looks up the agent's latest
  review and requires a rejection. `POST /resume-sessions` remains available for
  identifier-only callers. It accepts a mobile or PAN, sends a code only when
  it can resolve the linked mobile, and always returns the same generic
  challenge message. The SDK uses `POST /sessions` for its Get started entry.
  Reservations store a keyed HMAC of the PAN in `onboarding_bindings.pan_hash`.
  Older bindings without a hash can still be opened by their mobile.
- **Limits and tokens.** The shared OTP flow allows 3 sends, 3 tries per OTP,
  and 6 wrong entries in 15 minutes. Quotas use `AUTH_IP_LIMIT`,
  `AUTH_MOBILE_LIMIT` and `AUTH_WINDOW_SECONDS`. Applicant requests allow 120
  per minute per mobile, with tighter limits on selected operations.
  `Authorization: Bearer oa_...` uses hashed Redis token keys, a 15-minute
  sliding idle timeout and a 2-hour absolute limit. `POST /logout` revokes the
  token. Agent endpoints reject applicant bearer tokens, and onboarding
  endpoints require applicant authentication independently of agent cookies.
- **Creation.** `POST /application` accepts `{agentType}` using the entry token
  returned for `new`. It reserves one application for the verified mobile and
  PAN, using the same reservation and Core reference on a retry. It returns
  the application and its bearer token. An entry token cannot read or edit
  an application.
- **Application.** `GET /application` returns Core's record with masked values
  (mobile, PAN, Aadhaar, GSTIN, email), `currentStep`, `completedSteps`,
  `allowedNextSteps`, `editableSections`, `allowedDocumentTypes`,
  `requiredDocumentTypes`, `readyToSubmit` and, for re-KYC, `corrections`. The BFF
  derives these from the approved flow and the agent type and blocks out-of-order
  writes with `409 ONBOARDING_STEP_UNAVAILABLE` (or `422 ONBOARDING_INCOMPLETE` with
  `required`). Every write carries `Idempotency-Key` (a UUID, namespaced per application
  into Core's `clientRef`) and the latest `expectedVersion`; a stale one is
  `409 ONBOARDING_VERSION_MISMATCH`. `PUT /application/sections/{personal|address|declarations|business}`
  maps to Core's section operation. Personal email must be the verified email
  (`422 EMAIL_NOT_VERIFIED`).
- **Email OTP.** `POST /application/email-otp` and `/email-otp/verify` (BFF owned,
  same flow limits, sealed verified address). Delivery goes through `EmailOtpSender`;
  the default sender refuses production and a real adapter is a later task.
- **Checks.** `pan-check`, `pan-declaration`, `aadhaar-otp` (+ `/resend`, `/verify`),
  `wallet` (+ `GET wallet/{attemptId}`), `gstin-check`, `bank-checks` (+ `GET`),
  `bank-mismatch-consent`, `bank-ocr`, `agreement-consent`, `agreement`
  (+ `GET agreement/{documentId}` PDF), `esign` (+ `GET esign/{attemptId}`). Aadhaar
  and OTP values are forwarded to Core only: not logged, audited, cached or stored.
  Wallet and eSign URLs are returned only when their origin is allowed by
  `HOSTED_PROVIDERS` (`aadhaarWallet` / `esign` `allowedOrigins`, exact HTTPS origins;
  empty means HTTPS-only in production, and local/test defaults to the fixture origin);
  otherwise the call fails with 503 without a URL. The effective `openInBrowser` flag
  equals `Boolean(attempt.openInBrowser) || provider.openInBrowser`, and BFF sends a
  validated BFF-controlled `returnUrl` to Core. The app polls status and reads the
  application again, since a poll can advance its version. Lookups `GET /lookups/pincodes/{pincode}` and `/lookups/ifsc/{ifsc}`
  are cached in Redis (24 hours and 7 days, successes only).
- **Documents.** `POST /application/documents?type=&expectedVersion=` takes the raw
  file with `Content-Type` `image/png`, `image/jpeg` or `application/pdf` (the same
  raw-body pattern as credit slips and IIBF files; there is no multipart dependency).
  Up to 5 MiB, checked for magic bytes, structure and active PDF content, registered
  with Core, and kept sealed (`DATA_KEY` versions, rotation-compatible `<version>.<base64>`
  envelope). `GET /application/documents/{documentId}` returns only the applicant's
  own file. Replacing a type removes the older sealed copy.
- **Submit and status.** `POST /application/submit` needs `consentTimestamp` (within 15
  minutes) and a ready, signed application, then Core creates the pending review.
  A retry after success returns the committed result. `GET /application/status`
  returns `draft`, `submitted`, `approved` or `rejected` from Core, with rejection
  reason codes and document IDs for rejected reviews. For an approved new applicant,
  `signInReady: true` tells the SDK to show “Approved. Check SMS to sign in.”
- **Provisioning.** The `kyc-decisions` worker polls Core draft.22 at
  `TXN_FEED_INTERVAL_MS` and stores a separate cursor in `core_feed_cursors`. An
  approval creates an active portal agent under the Core UUID, with a hashed
  temporary password and an encrypted SMS in the existing outbox. SMS completion
  clears the outbox entry and makes sign-in ready. Replayed events keep the account
  and credentials intact. Delivery failures retry with exponential backoff and
  persistent failures increment `bff_worker_kyc_decision_retries_exhausted_total`.
  An unconfirmed delivery can repeat the same password if the sender accepts it
  before the BFF records completion. If a pending credential expires, a retry
  renews it before delivery. The production SMS adapter still needs to be wired in.
  `TEMP_CREDENTIAL_TTL_HOURS` defaults to 24 (range 1–168). First login requires
  the usual second factor, then password change and separate PIN and six-digit
  TPIN setup. Core simulator migration 0018 creates the decision feed.
- **Re-KYC.** `corrections` come from the final review's rejected documents (and
  an information mismatch). Only the listed sections and documents are editable and
  required; the other routes return 409. An approved review without corrections cannot
  start a session.
- **Config.** Migration 0042 adds `onboarding_configs` (`draft` / `published` / `retired`,
  with a partial unique index enforcing one `published` row and no deletes) and
  `onboarding_bindings.config_version`. On startup the BFF seeds version 1 from
  `src/modules/onboarding/default-config.ts` if the table is empty (idempotent via
  `ON CONFLICT DO NOTHING`). `GET /sdk/onboarding/v1/config` is public (IP rate-limited,
  strong `ETag` from SHA-256 checksum, `Cache-Control: no-cache`, `304` on
  `If-None-Match`) and returns `{ version, config }`; with an applicant application
  bearer token it returns the version pinned to that application (existing null
  bindings default to version 1). Applications pin the current published version on
  creation (`POST /application` and re-KYC). Published config is cached in-process
  for 10 s (`ONBOARDING_CONFIG_CACHE_TTL_MS`) and invalidated across instances via
  Redis pub/sub (`bff:<DEPLOY_ENV>:onboarding:config-updated`); immutable versioned
  snapshots are cached by version. Section writes (`PUT /application/sections/:section`)
  and `flow.ts` validate fields and skip disabled or `when`-excluded toggleable steps
  using the application's pinned config. Manage versions from the CLI with
  `pnpm --filter @rd/bff onboarding-config:show` and
  `pnpm --filter @rd/bff onboarding-config:publish <file.json>` (which validates,
  retires the previous published version without deleting it, publishes the new
  version, and writes an `onboarding.config.published` entry to `audit_log`).
- **Audit and metrics.** Actions `onboarding.*` have no actor and carry
  `applicationId`, `kind`, `section` or `type` only (never mobile, PAN, email or
  codes). `bff_onboarding_events_total{event}` counts them next to the standard
  route metrics.

`spec/onboarding-integration.spec.ts` runs the whole API against Postgres, Redis and the Core
simulator; `spec/onboarding-flow.spec.ts` covers the pure rules.

## Legacy reference mapping (read only)

| Old call / rule                                                                       | New route / implementation                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| common `/captcha/V1/captcha-image`, token + canvas                                    | GET /portal/auth/v1/captcha → CaptchaProvider, Redis single-use challenge                                                                                                                                                  |
| auth `/auth/V1/login`, encrypted envelope/sessionKey/sessionReferenceNumber           | POST /portal/auth/v1/login → auth service/repository, server Argon2id and opaque cookie; no old envelope/browser encryption                                                                                                |
| AgentLoginForm registerMobileNo, phoneRegex `^[6-9]\d{9}$`; nonempty password/captcha | login zod input mobile, password and captcha object; mobile rule retained, password not trimmed                                                                                                                            |
| response 200 / 201 plus loginType, trusted lct cookie → OTP/PIN                       | always pending_2fa after the password (agent picks OTP or PIN each login); 403 TWO_FACTOR_REQUIRED; P1.2 factors, no trusted-cookie bypass                                                                                 |
| nodeHeaderApi / session storage agent profile                                         | GET /portal/auth/v1/me → active agent profile/role/entitlements from Postgres                                                                                                                                              |
| `/logout/logoutService` and expired-session client storage cleanup                    | POST /portal/auth/v1/logout revokes Redis, /me returns SESSION_EXPIRED; UI/cache reset P1.3                                                                                                                                |
| `/auth/generateOtp/sms`, `/auth/2FAVerify/2FA_GENERATE_OTP/sms`                       | POST /portal/auth/v1/2fa/otp, /portal/auth/v1/2fa/otp/verify; six digits, OTP_INVALID / OTP_EXPIRED / OTP_LIMIT_REACHED; resend replaces previous challenge                                                                |
| `/auth/2FAVerify/2FA_TPIN_VERIFY/lpin`, SHA256 browser PIN                            | POST /portal/auth/v1/2fa/pin/verify with plaintext over TLS; Argon2id pin_hash and shared lockout, PIN_INVALID                                                                                                             |
| `/auth/generateOtp2FA`, `/auth/2FA/register`, `/auth/verifyOtpForG2FA`                | Removed in P3a.1: TOTP no longer exists                                                                                                                                                                                    |
| `/auth/V1/resetPassword`, `/auth/resetPassword`, `/auth/generateResetOtp`             | POST /portal/auth/v1/recovery/password with mobile + captcha; same response for missing accounts. /pin starts on the pending 2FA session without a body                                                                    |
| `/auth/verifyOtp/RESET_PASSWORD_V1`, `/auth/resetLpin`                                | POST /portal/auth/v1/recovery/{password,pin}/verify → resetToken; password /reset requires web PIN or TPIN plus PAN/DOB; PIN /reset requires the same pending session and TPIN/PAN/DOB. Single-use and revoke all sessions |
| client-only resend counters, OTP timeout/limit/invalid errors                         | Redis TTL, atomic attempt cap and resend cooldown; server owns enforcement; P1.3 maps stable codes to translated messages                                                                                                  |
| money TPIN and Firebase token registration                                            | TPIN is sent in each `POST /portal/transactions/v1/transactions` body (P3a.1, no step-up window); POST/DELETE /portal/push/v1/push-tokens for an active session; no browser Firebase work yet                              |

Auth tests run pure logic and fastify.inject without containers. Real Redis Lua,
Postgres row-lock lockout, migrations, durable audit and login tests use
Testcontainers; they skip locally when Docker is unavailable and **fail in CI**
if Docker cannot be reached. A local skip is not integration acceptance.

## Auth development flows and contracts

Apply the migrations with `db:migrate` before starting.
Runtime roles need factor writes, credential updates and device/push-token CRUD;
the worker needs token reads. Continue using a separate migrator owner.

New config keys (schema, example and deployment inventory share the parity test):

| Key                             | Default | Bound / purpose                                                                                                   |
| ------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| CAPTCHA_TTL_SECONDS             | 300     | Maximum 600; security question lifetime                                                                           |
| OTP_TTL_SECONDS                 | 300     | Maximum 300; challenge lifetime                                                                                   |
| OTP_ATTEMPTS                    | 3       | Maximum 10; tries per OTP (P3a.1)                                                                                 |
| OTP_RESEND_SECONDS              | 30      | Positive; resend cooldown                                                                                         |
| OTP_FLOW_MAX_SENDS              | 3       | Sends per flow (login 2FA session or recovery binding); 1–10                                                      |
| OTP_FLOW_MAX_WRONG              | 6       | Wrong entries across one flow; 1–30                                                                               |
| OTP_FLOW_TTL_SECONDS            | 900     | Flow state lifetime in Redis                                                                                      |
| PASSWORD_RESET_COOL_OFF_MINUTES | 1440    | Default payment cooling-off period after password recovery, 0–4320. A database override takes effect immediately. |
| RECOVERY_TTL_SECONDS            | 300     | Maximum 600; reset capability lifetime                                                                            |
| SMS_TRANSPORT                   | fake    | `fake` (local/test only) or `gateway`. `DEPLOY_ENV=production` rejects `fake`.                                    |
| PUSH_TRANSPORT                  | fake    | `fake` (local/test only) or `fcm`. `DEPLOY_ENV=production` rejects `fake`.                                        |
| FCM_PROJECT_ID                  | unset   | Required when `PUSH_TRANSPORT=fcm`; Firebase project ID for FCM HTTP v1.                                          |
| FCM_SERVICE_ACCOUNT_FILE        | unset   | Required when `PUSH_TRANSPORT=fcm`; path to readable service-account JSON (`client_email`, `private_key`).        |
| EMAIL_TRANSPORT                 | fake    | `fake` or `smtp`. `DEPLOY_ENV=production` and production mode require SMTP (unless test auth).                    |
| SMTP_HOST                       | unset   | Required with SMTP. The dev example uses `127.0.0.1`.                                                             |
| SMTP_PORT                       | 587     | SMTP server port. The dev example uses 1025.                                                                      |
| SMTP_SECURE                     | false   | `true` for implicit TLS. With `false`, use STARTTLS when offered.                                                 |
| SMTP_USER                       | unset   | Optional SMTP username. Set along with `SMTP_PASSWORD`.                                                           |
| SMTP_PASSWORD                   | unset   | Optional SMTP password. Set along with `SMTP_USER`.                                                               |
| EMAIL_FROM                      | unset   | Required sender with SMTP. Local stacks use `no-reply@v2.localhost`.                                              |

All new writes require the existing Origin/header CSRF pair. Responses are
no-store. Regenerate using `pnpm api:generate`; `pnpm api:check` checks OpenAPI,
the RTK Query client and generated MSW handlers. TOTP was removed in P3a.

1. Fresh `db:seed` creates fictional agents 9000000001 (active, PIN `246810` and TPIN
   `135790` set), 9000000002 (active, first login: no PIN or TPIN yet) and 9000000003
   (suspended); password `Fake-development-only!42`. Existing seeded accounts are
   skipped, not overwritten; use a fresh disposable database for this fixture.
2. Login any agent, retain the pending cookie from 403 TWO_FACTOR_REQUIRED, then
   GET `/portal/auth/v1/2fa` for `methods` (`otp` always, `pin` only when a PIN is set and not
   locked). POST `/portal/auth/v1/2fa/pin/verify` with `{code}`, or `/portal/auth/v1/2fa/otp` then
   `/portal/auth/v1/2fa/otp/verify` with `{id,code}`. The agent chooses on every login. Replace
   the cookie with the returned ID.
3. `GET /portal/auth/v1/me` lists `required` (`password_change`, `pin_setup`, `tpin_setup`) and
   `moneyBlockedUntil`. While `required` is non-empty every active-session route
   except `/me`, `/logout`, `/password/change`, `/pin/setup`, `/tpin/setup` and `/push-tokens` returns 403
   `SETUP_REQUIRED`. POST `/portal/auth/v1/pin/setup {pin}` / `/portal/auth/v1/tpin/setup {tpin}` set a
   six-digit value (not repeated or consecutive; TPIN differs from PIN), bump the
   credential generation and return a rotated cookie. A TPIN set again after a
   support reset starts the `MONEY_COOLDOWN_SECONDS` block.
4. Recover a password or PIN.
   - To recover a password, POST `/portal/auth/v1/recovery/password` with `{mobile,captcha:{id,answer}}`.
     POST its `/verify` with `{mobile,id,code}` and `/reset` with
     `{resetToken,secret:{type,value},proof:{type,value},newPassword}`. The secret is
     a six-digit `pin` (web) or `tpin`; the proof is `pan` or `dob` (`YYYY-MM-DD`).
     Missing accounts use dummy factor and identity checks and the same challenge
     and rejection responses. Captcha is checked before the mobile issuance quota.
     App clients use the same bodies and responses at
     `/app/auth/v1/recover/password`, `/verify` and `/reset`. All three are public,
     with challenges shared across web and app.
   - To recover a PIN, POST `/portal/auth/v1/recovery/pin` without a body on the original pending 2FA
     session. POST its `/verify` with `{id,code}` and `/reset` with
     `{resetToken,proof:{type,value},newPin}`, where type is `tpin`, `pan` or
     `dob`. A locked PIN requires support (`PIN_LOCKED`).
   - Verify returns `{resetToken,expiresIn}`. A failed proof returns
     `PROOF_INVALID` with `attemptsLeft` and spends the same flow budget as a
     wrong OTP. Exhaustion returns `OTP_LIMIT_REACHED` and invalidates the reset
     token. OTP and reset token lifetimes are bounded by the remaining flow TTL.
     Web PIN and identity proof checks leave credential lock counters untouched.
     Wrong TPINs during password recovery count toward the daily TPIN lock;
     locked TPINs return `TPIN_LOCKED`. A successful password reset returns
     `{status:"ok"}`, revokes web and app sessions and the app device binding,
     and resets the app PIN for setup at the next sign-in. It sends SMS and
     push security alerts and clears the prior push registrations.
   - After password recovery, TPIN money submits return HTTP 403
     `PASSWORD_RESET_COOL_OFF` with `moneyBlockedUntil` (UTC ISO timestamp)
     and localized detail. The shared guard uses the last reset time plus the
     current global setting. Sign-in and reads remain available. Back-office
     admins can GET/PUT `/admin/settings/v1/auth` with `passwordResetCoolOffMinutes`
     (0 disables; a null GET value means the BFF uses its environment default).
5. `POST /portal/transactions/v1/transactions` carries `tpin` in its body (see P3a.1 below).
6. POST `/portal/push/v1/push-tokens` with `{deviceId:<uuid>,token,platform:"web"}`; repeat to
   update the device, DELETE the same route with `{deviceId}` to unregister.
   A token or device claimed by another active agent transfers to that latest
   registrant: old matching rows are deleted in the same transaction. Device
   transfer clears earlier trust; competing claims serialize using transaction
   advisory locks. Maximum 20 registrations per agent. DELETE and logout removal
   remain agent-scoped, so a previous owner's late logout cannot delete the new
   registration. P1.3 sends `{deviceId}` on logout. No public send-push endpoint.

`SmsSender` and `PushSender` are interfaces. Defaults log masked destinations or
event metadata only, never codes/tokens, and refuse production delivery. Inject
a capturing SmsSender through buildApp in dev/test to obtain fictional OTPs
(see factors-integration.spec.ts); no debug endpoint exposes them. `createPushQueue`
enqueues `{agentId,event}` using a dedicated unprefixed ioredis
connection; worker/queue apply the environment BullMQ prefix themselves. Worker
connections require maxRetriesPerRequest:null. Three exponential retries and
bounded completed/failed retention are configured. Delivery reads current tokens,
so unregistering a token before job execution removes its destination.

Production follow-ups include real SMS/Firebase adapters and secrets, delivery
timing parity, invalid-token cleanup and real-subdomain browser acceptance.
See the [threat model](../docs/THREAT_MODEL_AUTH.md) and the
project plan.

## Test-server auth (P1.2a point 10)

`DEPLOY_ENV=test` + `TEST_AUTH_ENABLED=true` (and, in production mode, the host
marker `/etc/rudra-test-auth`) replace the fake SMS sender with a private Redis
inbox for registered fixture agents only. Codes are never logged or returned by
the API; operators read one through `dist/tools/test-inbox.js` (via the SSH
helper) and provision fixtures with `dist/tools/test-agents.js [--reset]`.
Onboarding applicants use the same inbox, only for fictional contacts: mobiles
`99991xxxxx` (outside the fixture-agent range) and emails `*@example.test`. Other
mobiles are refused. For other email addresses the worker uses the configured SMTP
or fake sender. Both inbox OTPs are read by
challenge ID with the same tool (`deploy:local:otp`, `readOtp` in `e2e/support/helpers.ts`).
The A5 temporary password is read once by application UUID with `readTemporaryPassword`.
Fixtures live in `src/modules/test-auth/test-auth.ts`; migration 0005 adds the
`test_agents` registry. Server setup: [test-server auth runbook](../deploy/RUNBOOK.md#test-server-auth-test-server-only).

## Frontend auth mocks

The `@rd/api-client/mocks` handlers support `?apiMockScenario=pending-otp`,
`pending-pin` (OTP and PIN offered), or `first-login` (PIN and TPIN setup required
after login). The fictional verification code is `123456` for each method and recovery. Other scenarios are
`invalid-credentials`, `captcha-invalid`, `rate-limit`, `otp-expired`,
`otp-limit`, `session-expired`, and `server-error`; the default is `success`.

OTP issue responses include `resendIn` (null when the send cap is reached) and `sendsLeft`. Cooldown refusals return their remaining time in `Retry-After`; an exhausted flow is 429 `OTP_LIMIT_REACHED`. Test fixture resets clear the password recovery binding; factor and PIN recovery bindings include revoked session IDs and expire naturally.

## P3a.1 agent factors (migrations 0007 and 0008)

- Login is password, then SMS OTP or PIN (both for every agent, chosen per login). TOTP,
  `agent_2fa`, `agents.two_factor_required`, `/step-up*`, `STEP_UP_SECONDS` and
  `CORE_ADAPTER` are gone (0008; a live PIN lock is carried into `pin_locked_at`).
- Password: 5 wrong entries lock login for `AUTH_LOCK_SECONDS` (3600), automatic unlock.
  PIN and TPIN: `FACTOR_DAILY_LOCK_THRESHOLD` (3) wrong entries per IST day lock that
  factor until support clears it (`*_locked_at`); a correct entry does not reset the
  day's count; only failures after the password step count; state is Postgres-only
  (`SELECT ... FOR UPDATE`). A PIN or TPIN lock never blocks the password step or OTP
  login. Password recovery's web PIN check is read-only.
- OTP flow limits (Redis Lua, `otp:flow:*`): `OTP_FLOW_MAX_SENDS`, `OTP_ATTEMPTS` per OTP,
  `OTP_FLOW_MAX_WRONG` across the flow. An exhausted flow is 429 `OTP_LIMIT_REACHED` and,
  for login 2FA, revokes the pending session and clears the cookie. `OTP_INVALID` carries
  `attemptsLeft`; challenges carry `sendsLeft`.
- `POST /portal/transactions/v1/transactions`: session guard, money rate limit, entitlement, money cooldown
  (`MONEY_COOLDOWN` with `Retry-After`), then TPIN verify (`TPIN_REQUIRED`, `TPIN_INVALID`
  with `attemptsLeft`, `TPIN_LOCKED`, `TPIN_SETUP_REQUIRED`), then idempotency and create. The
  TPIN is checked again on every retry and is never hashed into the idempotency key, logged,
  audited or stored; audit rows are `transaction.tpin.accepted|rejected` with the key only.
- Fixtures: seed agents above; test-server fixtures `first-login`, `ready`, `pin-locked`,
  `tpin-cooldown`, `disabled` (9999000001-05) with `TEST_FIXTURE_PASSWORD`, `_PIN`, `_TPIN`.

## P3a.2 credential changes and security alerts

| Active-session route                   | Body                            | Result                                                                                                                                           |
| -------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST `/portal/auth/v1/password/change` | `{currentPassword,newPassword}` | Accepts a forced-change session and clears `must_change`. Wrong current password spends the login lock budget and returns `INVALID_CREDENTIALS`. |
| POST `/portal/auth/v1/pin/change`      | `{currentPin,newPin}`           | Wrong current PIN returns `PIN_INVALID` with `attemptsLeft` or `PIN_LOCKED`.                                                                     |
| POST `/portal/auth/v1/tpin/change/otp` | Empty                           | Sends an OTP bound to the active session.                                                                                                        |
| POST `/portal/auth/v1/tpin/change`     | `{id,code,newTpin}`             | Requires a set, unlocked TPIN and the SMS OTP. Starts the money cooldown. OTP exhaustion leaves the active session intact.                       |

Credential changes return `{status:"ok"}` and a rotated cookie. A stale generation
returns `SESSION_EXPIRED`. PIN and TPIN policy returns `PIN_TOO_WEAK` or
`TPIN_SAME_AS_PIN`. A cooling-down money write returns `MONEY_COOLDOWN` with
`Retry-After`. Passwords allow 12–128 characters and PINs/TPINs use six digits.

`IDENTITY_PEPPER_CURRENT_VERSION` defaults to 1 and selects the required
`IDENTITY_PEPPER_V1` or `IDENTITY_PEPPER_V2` (at least 32 characters). Keep the
older pepper configured while rows use it. Supply both existing proof values
when moving a row to a new version. Seed and test-auth fixtures use the fictional
PAN `ABCDE1234F` and DOB `1990-01-01`. Test fixture reset rewrites both HMACs.

Push events are `new_device_login`, `wrong_password`, `wrong_pin`, `wrong_tpin`,
`wrong_otp`, `factor_locked` and `tpin_changed`. Wrong-attempt alerts are
coalesced per agent and factor for `ALERT_COALESCE_SECONDS` (900 by default).
The worker looks up registered tokens at delivery. An optional login `deviceId`
survives 2FA rotation. A supplied, previously unseen ID is recorded after 2FA;
an ID already registered to another agent stays with its owner.

## Observability

Both local BFF instances expose private `/metrics` on their application ports.
The worker exposes `/metrics` on `127.0.0.1:9401` by default. Set
`WORKER_METRICS_PORT` to override it. Transaction event streams have a separate
connection gauge, since stream lifetime would distort HTTP latency.

Set `OTEL_EXPORTER_OTLP_ENDPOINT` to an OTLP/HTTP base URL such as
`http://127.0.0.1:4318` to enable tracing in the BFF and worker. The SDK starts
before application imports and adds `/v1/traces` to the base URL. Core fetches
receive the active client span's `traceparent`. Logs emitted within an active
span include `trace_id` and `span_id`. Exported traces only carry the approved
metadata and omit raw URLs, headers, bodies, SQL, Redis keys and exception
details.

See the [local ops stack](../deploy/ops/README.md) for scrapes, dashboards,
alerts, and launchd setup.

### Trace one request

BFF and admin-api accept a client-supplied `X-Request-ID` matching
`[A-Za-z0-9-]{8,64}` (otherwise they generate a UUID), echo it on the
`X-Request-ID` response header, and forward it to Core. Clients may also send
`X-Client: <app>[/<module>]@<version>` (matching
`^[a-z0-9-]{1,32}(/[a-z0-9-]{1,32})?@[A-Za-z0-9._+-]{1,40}$`, length ≤ 100;
invalid values are ignored). Every HTTP response log line includes `requestId`,
`method`, `route` (matched route template or `"unmatched"`), `status`, `ms`,
`actorKind` (`agent`, `applicant`, `staff`, or `anonymous`), pseudonymous
`actorId` (agent/application/staff UUID when authenticated), and `client` (when
valid). HTTP metrics carry the versionless `client` label (`<app>[/<module>]` or
`unknown`), and audited rows record `audit_log.meta.client`. Every BFF → Core
call logs `method`, `route`, `status`, `ms`, `requestId`, and `retries` (with
`code` at `warn` on failure).

To trace a single request across BFF, admin-api and Core simulator logs:

```sh
grep "<requestId>" /var/log/rudra/bff/bff-*.log /var/log/rudra/admin-api/admin-api.log /var/log/rudra/core-sim/core-sim.log
```

## App surface (`/app`)

The Android agent app signs in under `/app/auth/v1` using password, captcha and one-time SMS proof. It then binds a P-256 device key and sets or verifies a six-digit app PIN. A full sign-in on the same installation resets the app PIN. The web PIN is independent. The app can register a separate P-256 key for biometric unlock.

App sessions use `Authorization: Bearer app_…`. Access tokens have a ten-minute Redis TTL. The BFF also checks the active device, refresh family and credential generation on each guarded request. Refresh is device-signed and rotates the token. Replayed refresh tokens revoke the family. A new device binding revokes the previous device and its families. App requests have no cookie or CSRF requirement.

Dashboard, wallet, reports, transactions, profile and push-token routes share the portal handlers under `/app/{domain}/v1`. They retain the existing route suffixes, including repeated segments such as `/app/wallet/v1/wallet` and `/app/dashboard/v1/dashboard/summary`. Recharge and BBPS share the portal handlers under `/app/recharge/v1` and `/app/bbps/v1`. Credit, settlement, network and UPI share the portal handlers under `/app/credit/v1`, `/app/settlement/v1`, `/app/network/v1` and `/app/upi/v1`. WP15 will address the portal path layout. These app operations use the `appBearer` OpenAPI security scheme. They skip web PIN setup and enforce password and TPIN setup wherever the shared handler requires account setup.

Recharge, BBPS and settlement payments use `POST /app/transactions/v1/transactions`. Settlement account deletion, network transfers, credit request creation and UPI collection creation also require a valid TPIN on the app surface, including retries with the same `Idempotency-Key`. Credit slips use a raw PNG, JPEG or PDF request body. `GET /app/auth/v1/session` returns service entitlements and the expiry of any active money cooldown.

DMT, CMS, PG and AePS share the portal handlers under `/app/dmt/v1`, `/app/cms/v1`, `/app/pg/v1` and `/app/aeps/v1`. Submit DMT and AePS transactions through `POST /app/transactions/v1/transactions`. The app uses the same TPIN checks as the portal for these transactions, CMS payments, PG hosted sessions and PG beneficiary status changes.

Open the PG hosted page using the `redirectUrl` from `POST /app/pg/v1/sessions`. The configured PG return URL, whose default path is `/pg/return`, is a portal page that expects a browser session. The app can intercept that navigation and fetch status with `GET /app/pg/v1/payments/{id}` using the ID returned when the session was created. Bill-collect and insurance remain portal services.

The following portal endpoints have no app twin and exist only under `/portal`:

- `GET /portal/transactions/v1/transactions/events` streams events and revalidates the portal cookie session throughout the connection.
- `GET /portal/auth/v1/me/sessions` and `POST /portal/auth/v1/me/sessions/revoke` manage portal sessions. `POST /portal/auth/v1/logout` clears the portal session cookie. Other web sign-in and factor flows that issue or rotate cookies also exist only under `/portal/auth/v1`. The app manages its device session through `/app/auth/v1`.

The seeded `app_auth_settings` row defaults to SMS OTP. Setting `sim_binding` to `required` enables verification by outbound device SMS. Configure `APP_SIM_BINDING_NUMBER` for this mode and `APP_SMS_INBOUND_SECRET` for live inbound delivery. The provider posts to `/partner/sms/v1/inbound` with `X-Signature` containing the hex HMAC-SHA256 of the raw JSON body. Local development can simulate inbound delivery at `/_sim/app/sms/inbound` when both runtime and deployment environments are outside production.
