# API reference

The project has three HTTP APIs. Each one has an OpenAPI 3 contract in `contracts/`. Those files are the source of truth. The tables below are a map of the routes, copied from the contracts on 7 December 2026. Open the JSON file in an OpenAPI viewer (for example Swagger Editor or the Redocly VS Code extension) for request and response schemas.

| API             | Who calls it                                                                                              | Contract                                                                                         | Code                                    | Local port (dev) |
| --------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------- | ---------------- |
| Agent BFF       | Agent portal (browser) and the Android onboarding SDK                                                     | [contracts/bff-api/openapi.json](../contracts/bff-api/openapi.json) (182 operations)             | `bff/src`                               | 3001             |
| Back-office API | Back-office web and KYC web                                                                               | [contracts/admin-api/openapi.json](../contracts/admin-api/openapi.json) (75 operations)          | `admin/api/src`                         | 3301             |
| Core API        | The BFF and the back-office API call it. Java Core implements it; the Core simulator stands in until then | [contracts/core-api/openapi.json](../contracts/core-api/openapi.json) (128 operations, draft.30) | `bff/src/core` (contract and simulator) | 3201 (simulator) |

## Keeping contracts in sync

| Change                     | Command                                                                                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BFF route added or changed | `pnpm --filter @rd/bff openapi`, then `pnpm api:generate` (updates the typed RTK Query client and the MSW mock handlers in `packages/api-client`). `pnpm api:check` fails when they are stale.                                |
| Back-office route changed  | `pnpm --filter @rd/admin-api openapi`, then `pnpm --filter @rd/admin-web generate` and `pnpm --filter @rd/kyc-web codegen`. Checks: `pnpm admin:openapi:check`, `pnpm admin:web:codegen:check`, `pnpm kyc:web:codegen:check`. |
| Core contract changed      | Edit the zod schemas in `bff/src/core/contract`, then `pnpm core:generate`. `pnpm core:check` fails when the JSON is stale. Describe the change for the Java team in [CORE_CONTRACT.md](CORE_CONTRACT.md).                    |
| Test a real Core build     | `CORE_CONTRACT_BASE_URL=<core-url> pnpm --filter @rd/bff test spec/core-contract.spec.ts` runs the HTTP contract suite against it.                                                                                            |

All of these checks also run inside `pnpm verify`.

## Rules shared by the browser APIs

These apply to the BFF and the back-office API.

- **Sessions are cookies.** The BFF uses the host-only cookie `__Host-sid`, the back-office API `__Host-asid`. Both are `Secure` and `HttpOnly`. The BFF cookie is `SameSite=Lax`; the back-office cookie is `SameSite=Strict`. Browsers must send requests with credentials over HTTPS. Plain HTTP works only in local development.
- **CSRF protection.** Every write (`POST`, `PUT`, `PATCH`, `DELETE`) needs the exact allowed `Origin` and a fixed header: `X-Requested-With: portal` for the BFF and `X-Requested-With: admin` for the back-office API. Missing or wrong values return `403 ORIGIN_FORBIDDEN` or `403 CSRF_INVALID`. Exceptions: the BFF's `/sdk/onboarding/v1/*` routes (bearer token, no cookie) and the back-office `POST /admin/auth/v1/bootstrap` (one-time token).
- **CORS** allows only the configured exact origins (`PORTAL_ORIGIN` for the BFF; `ADMIN_WEB_ORIGIN` and `KYC_WEB_ORIGIN` for the back-office API).
- **Errors** use `application/problem+json`. The body has a machine-readable `code`, a user-facing `detail`, and a `requestId`. Validation errors (`422 VALIDATION_ERROR`) return `fieldErrors` (field path to message) on the BFF or `invalidFields` (field names) on the back-office API. On the BFF, `Accept-Language` selects the language for `detail` and `fieldErrors` from its EN/HI message catalogue (`en` or `hi`; the first matching English or Hindi tag wins, defaulting to `en`), and `application/problem+json` responses include `Content-Language` and `Vary: Accept-Language`. Every response carries `X-Request-ID`; use it to find the request in the logs (see "Trace one request" in the [BFF README](../bff/README.md#trace-one-request)).
- **Rate limits** return 429 with `Retry-After`. When the server is overloaded it sheds load with 503 and `Retry-After`.
- **Responses are `no-store`.** Nothing with personal data is cached by the browser.
- **Health.** `GET /healthz` checks that the process is alive. `GET /readyz` checks Postgres and Redis. `/metrics` (Prometheus) is for the reverse proxy and monitoring only.

## Agent BFF

### Sign-in flow

1. `GET /portal/auth/v1/captcha` → security question. `POST /portal/auth/v1/login` with mobile, password and captcha answer.
2. The login returns `403 TWO_FACTOR_REQUIRED` with a pending session cookie. `GET /portal/auth/v1/2fa` lists the allowed methods: `otp` always, `pin` when the agent has set one.
3. Send an SMS OTP (`POST /portal/auth/v1/2fa/otp`, then `POST /portal/auth/v1/2fa/otp/verify` with `{id, code}`) or verify the PIN (`POST /portal/auth/v1/2fa/pin/verify`). The session cookie is replaced with a full session.
4. `GET /portal/auth/v1/me` returns the agent profile and a `required` list (`password_change`, `pin_setup`, `tpin_setup`). While that list is not empty, protected routes enforce the required setup. TPIN-protected routes return `403 TPIN_SETUP_REQUIRED` when the missing setup is TPIN.
5. Sessions end after 15 minutes idle (sliding) or 10 hours total.

Password recovery uses `/portal/auth/v1/recovery/password` on web and `/app/auth/v1/recover/password` on app. POST the mobile and captcha, then POST `{mobile,id,code}` to `/verify`. POST `{resetToken,secret:{type,value},proof:{type,value},newPassword}` to `/reset`. The secret is `pin` (web PIN) or `tpin`; the proof is `pan` or `dob`. Success revokes web and app sessions and the app device binding. Web PIN recovery uses `/portal/auth/v1/recovery/pin`. The [BFF README](../bff/README.md#auth-development-flows-and-contracts) has every step and error code.

### Money requests

- After password recovery, TPIN-protected submits return HTTP 403 `PASSWORD_RESET_COOL_OFF` with a UTC ISO `moneyBlockedUntil` and an EN/HI detail until the cooling-off period expires. Sign-in and reads stay available.
- Every money create needs an `Idempotency-Key` header (a UUID). TPIN-protected submits also need the six-digit TPIN in the body: `POST /portal/transactions/v1/transactions`, device bookings, LIC and CMS payments, network transfers, PG sessions and PG account status changes. Wallet load requests (`POST /portal/credit/v1/requests`) and UPI collections (`POST /portal/upi/v1/collections`) also require TPIN. Retrying with the same key returns the first result and does not charge twice.
- The BFF saves the transaction before calling Core. A Core timeout leaves it `pending`. The worker then follows it to a final state and pushes changes to the browser over `GET /portal/transactions/v1/transactions/events` (server-sent events).
- A Core 4xx answer marks the transaction `failed` (`CORE_REJECTED`). If Core is unreachable the BFF returns 503 and releases the key, so the client can retry.

### Onboarding (Android SDK)

`/sdk/onboarding/v1/*` uses applicant bearer tokens. `GET /sdk/onboarding/v1/config` returns the current published onboarding config, or the version pinned to the applicant's application when called with an application bearer token. For entry, `POST /sdk/onboarding/v1/sessions` takes mobile, PAN and locale (`en` or `hi`) and sends an SMS code; `POST /sdk/onboarding/v1/sessions/{id}/otp/verify` resolves the applicant state (`new`, `draft`, `submitted`, `rejected`, or `registered`) and returns an entry or application token. `POST /sdk/onboarding/v1/resume-sessions` supports identifier-only resume (mobile or PAN), and `GET /sdk/onboarding/v1/sessions/{id}/otp/delivery` reports SMS delivery status for the OTP screen. A new applicant uses the entry token to choose an account type and create an application, which pins the current config version; section writes and bank checks validate against that pinned config. Application tokens expire after 15 minutes without use. See the [onboarding applicant API](../bff/README.md#onboarding-applicant-api-v1onboarding-p8-a2-and-a5).

### Routes

#### Health

| Method | Path       | Purpose                      |
| ------ | ---------- | ---------------------------- |
| GET    | `/healthz` | Process liveness             |
| GET    | `/readyz`  | Postgres and Redis readiness |

#### 2fa

| Method | Path                             | Purpose            |
| ------ | -------------------------------- | ------------------ |
| GET    | `/portal/auth/v1/2fa`            | Get pending factor |
| POST   | `/portal/auth/v1/2fa/otp`        | Issue factor otp   |
| POST   | `/portal/auth/v1/2fa/otp/verify` | Verify factor otp  |
| POST   | `/portal/auth/v1/2fa/pin/verify` | Verify factor pin  |

#### aeps

| Method | Path                             | Purpose                 |
| ------ | -------------------------------- | ----------------------- |
| GET    | `/portal/aeps/v1/banks`          | List aeps banks         |
| GET    | `/portal/aeps/v1/authentication` | Get aeps authentication |
| POST   | `/portal/aeps/v1/authenticate`   | Authenticate aeps agent |

#### bbps

| Method | Path                             | Purpose              |
| ------ | -------------------------------- | -------------------- |
| GET    | `/portal/bbps/v1/categories`     | List bbps categories |
| GET    | `/portal/bbps/v1/billers`        | List bbps billers    |
| POST   | `/portal/bbps/v1/payments/quote` | Quote bbps payment   |
| POST   | `/portal/bbps/v1/bills/fetch`    | Fetch bbps bill      |

#### captcha

| Method | Path                      | Purpose       |
| ------ | ------------------------- | ------------- |
| GET    | `/portal/auth/v1/captcha` | Issue captcha |

#### cms

| Method | Path                           | Purpose             |
| ------ | ------------------------------ | ------------------- |
| GET    | `/portal/cms/v1/billers`       | List cms billers    |
| POST   | `/portal/cms/v1/fetch`         | Fetch cms reference |
| POST   | `/portal/cms/v1/quote`         | Quote cms payment   |
| GET    | `/portal/cms/v1/payments`      | List cms payments   |
| POST   | `/portal/cms/v1/payments`      | Pay cms             |
| GET    | `/portal/cms/v1/payments/{id}` | Get cms payment     |

#### commission

| Method | Path                                        | Purpose                 |
| ------ | ------------------------------------------- | ----------------------- |
| GET    | `/portal/commission/v1/commission/plan`     | Get commission plan     |
| GET    | `/portal/commission/v1/commission/earnings` | Get commission earnings |

#### credit

| Method | Path                                            | Purpose                      |
| ------ | ----------------------------------------------- | ---------------------------- |
| GET    | `/portal/credit/v1/accounts`                    | Get credit accounts          |
| GET    | `/portal/credit/v1/deposit-banks`               | List credit deposit banks    |
| GET    | `/portal/credit/v1/deposit-banks/{id}/branches` | List credit deposit branches |
| POST   | `/portal/credit/v1/slips`                       | Upload credit slip           |
| POST   | `/portal/credit/v1/requests`                    | Create credit request        |
| GET    | `/portal/credit/v1/requests`                    | List credit requests         |
| GET    | `/portal/credit/v1/requests/{id}`               | Get credit request           |
| POST   | `/portal/credit/v1/requests/{id}/cancel`        | Cancel credit request        |

#### dashboard

| Method | Path                                     | Purpose               |
| ------ | ---------------------------------------- | --------------------- |
| GET    | `/portal/dashboard/v1/dashboard/summary` | Get dashboard summary |

#### devices

| Method | Path                               | Purpose               |
| ------ | ---------------------------------- | --------------------- |
| GET    | `/portal/devices/v1/catalogue`     | List device catalogue |
| GET    | `/portal/devices/v1/bookings`      | List device bookings  |
| POST   | `/portal/devices/v1/bookings`      | Create device booking |
| GET    | `/portal/devices/v1/bookings/{id}` | Get device booking    |

#### dmt

| Method | Path                                          | Purpose                  |
| ------ | --------------------------------------------- | ------------------------ |
| POST   | `/portal/dmt/v1/senders/lookup`               | Get dmt sender           |
| POST   | `/portal/dmt/v1/senders`                      | Register dmt sender      |
| POST   | `/portal/dmt/v1/senders/verify`               | Verify dmt sender        |
| POST   | `/portal/dmt/v1/senders/kyc/otp`              | Start dmt kyc otp        |
| POST   | `/portal/dmt/v1/senders/kyc/otp/verify`       | Verify dmt kyc otp       |
| POST   | `/portal/dmt/v1/senders/kyc/biometric`        | Submit dmt kyc biometric |
| POST   | `/portal/dmt/v1/senders/beneficiaries/lookup` | List dmt beneficiaries   |
| POST   | `/portal/dmt/v1/senders/beneficiaries`        | Add dmt beneficiary      |
| DELETE | `/portal/dmt/v1/beneficiaries/{id}`           | Delete dmt beneficiary   |
| GET    | `/portal/dmt/v1/ifsc/{ifsc}`                  | Lookup dmt ifsc          |
| POST   | `/portal/dmt/v1/quote`                        | Quote dmt                |

#### downloads

| Method | Path                             | Purpose        |
| ------ | -------------------------------- | -------------- |
| GET    | `/portal/downloads/v1`           | List downloads |
| POST   | `/portal/downloads/v1/{id}/file` | Download file  |

#### home

| Method | Path                        | Purpose  |
| ------ | --------------------------- | -------- |
| GET    | `/portal/dashboard/v1/home` | Get home |

#### insurance

| Method | Path                                     | Purpose                 |
| ------ | ---------------------------------------- | ----------------------- |
| POST   | `/portal/insurance/v1/renewals/search`   | List insurance renewals |
| POST   | `/portal/insurance/v1/lic/fetch`         | Fetch lic policy        |
| POST   | `/portal/insurance/v1/lic/quote`         | Quote lic premium       |
| GET    | `/portal/insurance/v1/lic/payments`      | List lic payments       |
| POST   | `/portal/insurance/v1/lic/payments`      | Pay lic premium         |
| GET    | `/portal/insurance/v1/lic/payments/{id}` | Get lic payment         |

#### kyc

| Method | Path                                                  | Purpose                       |
| ------ | ----------------------------------------------------- | ----------------------------- |
| GET    | `/portal/kyc/v1`                                      | Get agent kyc                 |
| POST   | `/portal/kyc/v1/otp`                                  | Start agent kyc otp           |
| POST   | `/portal/kyc/v1/otp/resend`                           | Resend agent kyc otp          |
| POST   | `/portal/kyc/v1/otp/verify`                           | Verify agent kyc otp          |
| POST   | `/portal/kyc/v1/biometric`                            | Submit agent kyc biometric    |
| GET    | `/portal/kyc/v1/partners`                             | List partner kyc              |
| GET    | `/portal/kyc/v1/record`                               | Get agent kyc record          |
| GET    | `/portal/kyc/v1/documents/{documentId}`               | Download kyc document         |
| GET    | `/portal/kyc/v1/partners/{id}/record`                 | Get partner kyc record        |
| GET    | `/portal/kyc/v1/partners/{id}/documents/{documentId}` | Download partner kyc document |

#### login

| Method | Path                    | Purpose |
| ------ | ----------------------- | ------- |
| POST   | `/portal/auth/v1/login` | Login   |

#### logout

| Method | Path                     | Purpose |
| ------ | ------------------------ | ------- |
| POST   | `/portal/auth/v1/logout` | Logout  |

#### me

| Method | Path                                             | Purpose                   |
| ------ | ------------------------------------------------ | ------------------------- |
| GET    | `/portal/auth/v1/me`                             | Get me                    |
| GET    | `/portal/auth/v1/me/login-history`               | List login history        |
| GET    | `/portal/auth/v1/me/sessions`                    | List active sessions      |
| POST   | `/portal/auth/v1/me/sessions/revoke`             | Revoke sessions           |
| GET    | `/portal/profile/v1/me/profile/details`          | Get profile details       |
| PUT    | `/portal/profile/v1/me/profile/details`          | Update profile details    |
| GET    | `/portal/profile/v1/me/profile/postal/{pinCode}` | Lookup postal code        |
| GET    | `/portal/profile/v1/me/profile/iibf`             | Get iibf certificate      |
| POST   | `/portal/profile/v1/me/profile/iibf`             | Upload iibf certificate   |
| GET    | `/portal/profile/v1/me/profile/iibf/file`        | Download iibf certificate |
| GET    | `/portal/profile/v1/me/profile/referrals`        | Get profile referrals     |
| GET    | `/portal/profile/v1/me/profile/terms`            | Get profile terms         |
| POST   | `/portal/profile/v1/me/profile/terms`            | Accept profile terms      |

#### network

| Method | Path                                | Purpose                  |
| ------ | ----------------------------------- | ------------------------ |
| POST   | `/portal/network/v1/members/search` | List network members     |
| POST   | `/portal/network/v1/lookup`         | Lookup network recipient |
| POST   | `/portal/network/v1/quote`          | Quote network transfer   |
| GET    | `/portal/network/v1/transfers`      | List network transfers   |
| POST   | `/portal/network/v1/transfers`      | Create network transfer  |
| GET    | `/portal/network/v1/transfers/{id}` | Get network transfer     |
| GET    | `/portal/network/v1/consent`        | Get network consent      |
| PUT    | `/portal/network/v1/consent`        | Set network consent      |

#### onboarding

| Method | Path                                                     | Purpose                                                  |
| ------ | -------------------------------------------------------- | -------------------------------------------------------- |
| GET    | `/sdk/onboarding/v1/config`                              | Get onboarding config (public, or pinned with token)     |
| POST   | `/sdk/onboarding/v1/sessions`                            | Start onboarding session                                 |
| POST   | `/sdk/onboarding/v1/rekyc-sessions`                      | Start rekyc session                                      |
| POST   | `/sdk/onboarding/v1/resume-sessions`                     | Start resume session                                     |
| GET    | `/sdk/onboarding/v1/sessions/{id}/otp/delivery`          | Get onboarding otp delivery                              |
| POST   | `/sdk/onboarding/v1/sessions/{id}/otp/resend`            | Resend onboarding otp                                    |
| POST   | `/sdk/onboarding/v1/sessions/{id}/otp/verify`            | Verify onboarding otp                                    |
| POST   | `/sdk/onboarding/v1/logout`                              | Logout onboarding applicant (applicant bearer token)     |
| POST   | `/sdk/onboarding/v1/application`                         | Create an application after account type selection       |
| GET    | `/sdk/onboarding/v1/application`                         | Get onboarding application (applicant bearer token)      |
| GET    | `/sdk/onboarding/v1/application/status`                  | Get onboarding status (applicant bearer token)           |
| PUT    | `/sdk/onboarding/v1/application/sections/{section}`      | Save onboarding section (applicant bearer token)         |
| POST   | `/sdk/onboarding/v1/application/email-otp`               | Start onboarding email otp (applicant bearer token)      |
| POST   | `/sdk/onboarding/v1/application/email-otp/verify`        | Verify onboarding email otp (applicant bearer token)     |
| GET    | `/sdk/onboarding/v1/lookups/pincodes/{pincode}`          | Lookup onboarding pincode (applicant bearer token)       |
| GET    | `/sdk/onboarding/v1/lookups/ifsc/{ifsc}`                 | Lookup onboarding ifsc (applicant bearer token)          |
| POST   | `/sdk/onboarding/v1/application/pan-check`               | Check onboarding pan (applicant bearer token)            |
| POST   | `/sdk/onboarding/v1/application/pan-declaration`         | Declare onboarding pan name (applicant bearer token)     |
| POST   | `/sdk/onboarding/v1/application/aadhaar-otp`             | Start onboarding aadhaar otp (applicant bearer token)    |
| POST   | `/sdk/onboarding/v1/application/aadhaar-otp/resend`      | Resend onboarding aadhaar otp (applicant bearer token)   |
| POST   | `/sdk/onboarding/v1/application/aadhaar-otp/verify`      | Verify onboarding aadhaar otp (applicant bearer token)   |
| POST   | `/sdk/onboarding/v1/application/wallet`                  | Start onboarding wallet (applicant bearer token)         |
| GET    | `/sdk/onboarding/v1/application/wallet/{attemptId}`      | Get onboarding wallet (applicant bearer token)           |
| POST   | `/sdk/onboarding/v1/application/gstin-check`             | Check onboarding gstin (applicant bearer token)          |
| POST   | `/sdk/onboarding/v1/application/bank-checks`             | Start onboarding bank check (applicant bearer token)     |
| GET    | `/sdk/onboarding/v1/application/bank-checks/{attemptId}` | Get onboarding bank check (applicant bearer token)       |
| POST   | `/sdk/onboarding/v1/application/bank-mismatch-consent`   | Accept onboarding bank mismatch (applicant bearer token) |
| POST   | `/sdk/onboarding/v1/application/bank-ocr`                | Run onboarding bank ocr (applicant bearer token)         |
| POST   | `/sdk/onboarding/v1/application/agreement-consent`       | Consent onboarding agreement (applicant bearer token)    |
| POST   | `/sdk/onboarding/v1/application/agreement`               | Generate onboarding agreement (applicant bearer token)   |
| GET    | `/sdk/onboarding/v1/application/agreement/{documentId}`  | Download onboarding agreement (applicant bearer token)   |
| POST   | `/sdk/onboarding/v1/application/esign`                   | Start onboarding esign (applicant bearer token)          |
| GET    | `/sdk/onboarding/v1/application/esign/{attemptId}`       | Get onboarding esign (applicant bearer token)            |
| POST   | `/sdk/onboarding/v1/application/documents`               | Upload onboarding document (applicant bearer token)      |
| GET    | `/sdk/onboarding/v1/application/documents/{documentId}`  | Download onboarding document (applicant bearer token)    |
| POST   | `/sdk/onboarding/v1/application/submit`                  | Submit onboarding application (applicant bearer token)   |

#### password

| Method | Path                              | Purpose         |
| ------ | --------------------------------- | --------------- |
| POST   | `/portal/auth/v1/password/change` | Change password |

#### pg

| Method | Path                                 | Purpose               |
| ------ | ------------------------------------ | --------------------- |
| GET    | `/portal/pg/v1/config`               | Get pg config         |
| POST   | `/portal/pg/v1/bin`                  | Lookup pg bin         |
| POST   | `/portal/pg/v1/quote`                | Quote pg              |
| GET    | `/portal/pg/v1/payments`             | List pg payments      |
| GET    | `/portal/pg/v1/payments/{id}`        | Get pg payment        |
| GET    | `/portal/pg/v1/accounts`             | List pg accounts      |
| POST   | `/portal/pg/v1/accounts`             | Add pg account        |
| POST   | `/portal/pg/v1/accounts/{id}/verify` | Verify pg account     |
| PUT    | `/portal/pg/v1/accounts/{id}/status` | Set pg account status |
| POST   | `/portal/pg/v1/sessions`             | Create pg session     |

#### pin

| Method | Path                         | Purpose    |
| ------ | ---------------------------- | ---------- |
| POST   | `/portal/auth/v1/pin/setup`  | Setup pin  |
| POST   | `/portal/auth/v1/pin/change` | Change pin |

#### profile

| Method | Path                           | Purpose     |
| ------ | ------------------------------ | ----------- |
| GET    | `/portal/dashboard/v1/profile` | Get profile |

#### push-tokens

| Method | Path                          | Purpose             |
| ------ | ----------------------------- | ------------------- |
| POST   | `/portal/push/v1/push-tokens` | Register push token |
| DELETE | `/portal/push/v1/push-tokens` | Delete push token   |

#### recharge

| Method | Path                            | Purpose                 |
| ------ | ------------------------------- | ----------------------- |
| GET    | `/portal/recharge/v1/operators` | List recharge operators |
| GET    | `/portal/recharge/v1/circles`   | List recharge circles   |
| POST   | `/portal/recharge/v1/lookup`    | Lookup recharge number  |
| GET    | `/portal/recharge/v1/plans`     | List recharge plans     |

#### recovery

| Method | Path                                       | Purpose                  |
| ------ | ------------------------------------------ | ------------------------ |
| POST   | `/portal/auth/v1/recovery/password`        | Recover password         |
| POST   | `/portal/auth/v1/recovery/password/verify` | Verify recovery password |
| POST   | `/portal/auth/v1/recovery/password/reset`  | Reset password           |
| POST   | `/portal/auth/v1/recovery/pin`             | Recover pin              |
| POST   | `/portal/auth/v1/recovery/pin/verify`      | Verify recovery pin      |
| POST   | `/portal/auth/v1/recovery/pin/reset`       | Reset pin                |

#### refunds

| Method | Path                                   | Purpose      |
| ------ | -------------------------------------- | ------------ |
| GET    | `/portal/transactions/v1/refunds`      | List refunds |
| GET    | `/portal/transactions/v1/refunds/{id}` | Get refund   |

#### reports

| Method | Path                                | Purpose       |
| ------ | ----------------------------------- | ------------- |
| GET    | `/portal/reports/v1/reports`        | List report   |
| GET    | `/portal/reports/v1/reports/export` | Export report |

One report covers every service: `service` is one of `recharge`, `bbps`, `bc`, `settlement`, `aeps`, `upi`, `pg`, `insurance` (LIC payments), `cms`, `network` or `credit`. Common query parameters: `from` and `to` (IST days, up to 31 days), `state`, `search` (transaction ID, partner reference, bill number or UTR), `sort` and `direction`, `cursor` and `limit`. Service-specific filters are `kind` (recharge, AePS), `category` (BBPS), `mode` (credit), `transferDirection` (network) and `cardType`/`cardNetwork` (PG). The list response returns the filters that apply to the chosen service, so the page renders them from the response. A service the agent is not enabled for returns `403 SERVICE_NOT_ENABLED`. Export returns CSV with up to 5,000 rows. Each service page keeps only its Today list; date-range reports are on this one page.

#### settlement

| Method | Path                                  | Purpose                   |
| ------ | ------------------------------------- | ------------------------- |
| GET    | `/portal/settlement/v1/accounts`      | List settlement accounts  |
| POST   | `/portal/settlement/v1/accounts`      | Add settlement account    |
| DELETE | `/portal/settlement/v1/accounts/{id}` | Delete settlement account |
| POST   | `/portal/settlement/v1/quote`         | Quote settlement          |
| GET    | `/portal/settlement/v1/ifsc/{ifsc}`   | Lookup settlement ifsc    |

#### subagents

| Method | Path                                 | Purpose                   |
| ------ | ------------------------------------ | ------------------------- |
| GET    | `/portal/subagents/v1/states`        | List sub agent states     |
| GET    | `/portal/subagents/v1/`              | List sub agents           |
| POST   | `/portal/subagents/v1/`              | Create sub agent          |
| GET    | `/portal/subagents/v1/{id}`          | Get sub agent             |
| PUT    | `/portal/subagents/v1/{id}/status`   | Set sub agent status      |
| PUT    | `/portal/subagents/v1/{id}/services` | Update sub agent services |

#### support

| Method | Path                         | Purpose               |
| ------ | ---------------------------- | --------------------- |
| GET    | `/portal/support/v1/tickets` | List support tickets  |
| POST   | `/portal/support/v1/tickets` | Create support ticket |

#### tpin

| Method | Path                              | Purpose               |
| ------ | --------------------------------- | --------------------- |
| POST   | `/portal/auth/v1/tpin/setup`      | Setup tpin            |
| POST   | `/portal/auth/v1/tpin/change/otp` | Issue tpin change otp |
| POST   | `/portal/auth/v1/tpin/change`     | Change tpin           |

#### transactions

| Method | Path                                          | Purpose             |
| ------ | --------------------------------------------- | ------------------- |
| POST   | `/portal/transactions/v1/transactions`        | Create transaction  |
| GET    | `/portal/transactions/v1/transactions`        | List transactions   |
| GET    | `/portal/transactions/v1/transactions/events` | Stream transactions |
| GET    | `/portal/transactions/v1/transactions/{id}`   | Get transaction     |

#### upi

| Method | Path                                     | Purpose               |
| ------ | ---------------------------------------- | --------------------- |
| GET    | `/portal/upi/v1/limits`                  | Get upi limits        |
| POST   | `/portal/upi/v1/quote`                   | Quote upi             |
| GET    | `/portal/upi/v1/collections`             | List upi collections  |
| POST   | `/portal/upi/v1/collections`             | Create upi collection |
| GET    | `/portal/upi/v1/collections/{id}`        | Get upi collection    |
| POST   | `/portal/upi/v1/collections/{id}/cancel` | Cancel upi collection |

#### wallet

| Method | Path                                 | Purpose              |
| ------ | ------------------------------------ | -------------------- |
| GET    | `/portal/wallet/v1/wallet`           | Get wallet           |
| GET    | `/portal/wallet/v1/wallet/statement` | Get wallet statement |

## Back-office API

Staff sign in with email and password (`POST /admin/auth/v1/login`). After five wrong passwords the account is locked for one hour. New and reset accounts get a temporary password that must be changed at first sign-in (`403 PASSWORD_CHANGE_REQUIRED` until then).

| Role          | Can do                                                                                                                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin`       | Manage staff users (`/admin/users/v1`), credit accounts (`/admin/credit/v1/accounts`), onboarding config (`/admin/onboarding-config/v1`) and downloads                                                                                                              |
| `manager`     | Create and activate agents, set entitlements and proofs, reset PIN, TPIN and password, clear money cooldowns, read agent KYC records, read/diff onboarding config, banners and notices, credit request reviews, incidents, IIBF reviews, support tickets, downloads |
| `officer`     | Look up agents and support tickets, set identity proofs, read agent KYC records, IIBF reviews, read credit requests and slips                                                                                                                                       |
| `support`     | Look up agents, reset PIN, TPIN or password, clear a money cooldown, answer support tickets, incidents, read credit requests and slips                                                                                                                              |
| `kyc_officer` | KYC web: own review queue and counts, review decisions                                                                                                                                                                                                              |
| `kyc_manager` | KYC web: reassign reviews, officers list, dashboard, report export, read/diff onboarding config                                                                                                                                                                     |

Some KYC routes also need a per-user grant, set by an admin: `kyc_document_verification` (change a document type; KYC roles only), `kyc_crm_agent` (`POST /kyc/cases/v1/crm/agents`) and `kyc_profile_edit` (profile lookup, documents and edit). The last two are checked by grant alone, whatever the role.

Roles are exact: `admin` does not get the other roles' routes automatically. `POST /admin/auth/v1/bootstrap` creates the first admin on an empty server. It works only once, with a one-time token (see "First admin" in the [back-office API README](../admin/api/README.md#first-admin)). The full role table for each route is in that README.

The admin-only `GET /admin/settings/v1/auth` and `PUT /admin/settings/v1/auth` are audited. The body is `{passwordResetCoolOffMinutes: number}` for PUT. The valid range is 0–4320 whole minutes, and 0 disables the block. A null value from GET means the BFF uses `PASSWORD_RESET_COOL_OFF_MINUTES` (default 1440).

### Routes

#### Health

| Method | Path       |
| ------ | ---------- |
| GET    | `/healthz` |
| GET    | `/readyz`  |

#### agents

| Method | Path                                               |
| ------ | -------------------------------------------------- |
| GET    | `/admin/agents/v1`                                 |
| POST   | `/admin/agents/v1`                                 |
| GET    | `/admin/agents/v1/{id}`                            |
| POST   | `/admin/agents/v1/{id}/activate`                   |
| PUT    | `/admin/agents/v1/{id}/entitlements`               |
| POST   | `/admin/agents/v1/{id}/factors/pin/reset`          |
| POST   | `/admin/agents/v1/{id}/factors/tpin/reset`         |
| GET    | `/admin/agents/v1/{id}/kyc`                        |
| GET    | `/admin/agents/v1/{id}/kyc/documents/{documentId}` |
| POST   | `/admin/agents/v1/{id}/money-cooldown/clear`       |
| POST   | `/admin/agents/v1/{id}/password/reset`             |
| PUT    | `/admin/agents/v1/{id}/proofs`                     |

#### banners

| Method | Path                     |
| ------ | ------------------------ |
| GET    | `/admin/banners/v1`      |
| POST   | `/admin/banners/v1`      |
| DELETE | `/admin/banners/v1/{id}` |
| PATCH  | `/admin/banners/v1/{id}` |

#### bootstrap

| Method | Path                       |
| ------ | -------------------------- |
| POST   | `/admin/auth/v1/bootstrap` |

#### credit

| Method | Path                                      |
| ------ | ----------------------------------------- |
| GET    | `/admin/credit/v1/accounts`               |
| POST   | `/admin/credit/v1/accounts`               |
| PATCH  | `/admin/credit/v1/accounts/{id}`          |
| GET    | `/admin/credit/v1/requests`               |
| GET    | `/admin/credit/v1/requests/{id}`          |
| POST   | `/admin/credit/v1/requests/{id}/decision` |
| POST   | `/admin/credit/v1/requests/{id}/slip-url` |
| POST   | `/admin/credit/v1/slips/view`             |

#### downloads

| Method | Path                       |
| ------ | -------------------------- |
| GET    | `/admin/downloads/v1`      |
| POST   | `/admin/downloads/v1`      |
| DELETE | `/admin/downloads/v1/{id}` |
| PATCH  | `/admin/downloads/v1/{id}` |

#### iibf

| Method | Path                                             |
| ------ | ------------------------------------------------ |
| GET    | `/admin/iibf/v1/certificates`                    |
| GET    | `/admin/iibf/v1/certificates/{agentId}`          |
| POST   | `/admin/iibf/v1/certificates/{agentId}/decision` |

#### incidents

| Method | Path                                |
| ------ | ----------------------------------- |
| GET    | `/admin/incidents/v1`               |
| DELETE | `/admin/incidents/v1/{serviceCode}` |
| PUT    | `/admin/incidents/v1/{serviceCode}` |

#### kyc

| Method | Path                                                              |
| ------ | ----------------------------------------------------------------- |
| POST   | `/kyc/cases/v1/crm/agents`                                        |
| GET    | `/kyc/cases/v1/dashboard`                                         |
| GET    | `/kyc/cases/v1/officers`                                          |
| GET    | `/kyc/cases/v1/open`                                              |
| PATCH  | `/kyc/cases/v1/profile`                                           |
| POST   | `/kyc/cases/v1/profile/lookup`                                    |
| GET    | `/kyc/cases/v1/profile/reviews/{reviewId}/documents/{documentId}` |
| GET    | `/kyc/cases/v1/queue`                                             |
| GET    | `/kyc/cases/v1/queue/counts`                                      |
| GET    | `/kyc/cases/v1/reasons`                                           |
| POST   | `/kyc/cases/v1/reports`                                           |
| POST   | `/kyc/cases/v1/reports/export`                                    |
| GET    | `/kyc/cases/v1/reviews/{reviewId}`                                |
| POST   | `/kyc/cases/v1/reviews/{reviewId}/decision`                       |
| GET    | `/kyc/cases/v1/reviews/{reviewId}/documents/{documentId}`         |
| PUT    | `/kyc/cases/v1/reviews/{reviewId}/documents/{documentId}/type`    |
| POST   | `/kyc/cases/v1/reviews/{reviewId}/reassign`                       |

#### login

| Method | Path                   |
| ------ | ---------------------- |
| POST   | `/admin/auth/v1/login` |

#### logout

| Method | Path                    |
| ------ | ----------------------- |
| POST   | `/admin/auth/v1/logout` |

#### me

| Method | Path                |
| ------ | ------------------- |
| GET    | `/admin/auth/v1/me` |

#### notices

| Method | Path                     |
| ------ | ------------------------ |
| GET    | `/admin/notices/v1`      |
| POST   | `/admin/notices/v1`      |
| DELETE | `/admin/notices/v1/{id}` |
| PATCH  | `/admin/notices/v1/{id}` |

#### onboarding-config

| Method | Path                                        |
| ------ | ------------------------------------------- |
| GET    | `/admin/onboarding-config/v1`               |
| POST   | `/admin/onboarding-config/v1`               |
| GET    | `/admin/onboarding-config/v1/diff`          |
| GET    | `/admin/onboarding-config/v1/{id}`          |
| PATCH  | `/admin/onboarding-config/v1/{id}`          |
| POST   | `/admin/onboarding-config/v1/{id}/publish`  |
| POST   | `/admin/onboarding-config/v1/{id}/rollback` |

#### password

| Method | Path                             |
| ------ | -------------------------------- |
| POST   | `/admin/auth/v1/password/change` |

#### support

| Method | Path                                    |
| ------ | --------------------------------------- |
| GET    | `/admin/support/v1/tickets`             |
| GET    | `/admin/support/v1/tickets/{id}`        |
| POST   | `/admin/support/v1/tickets/{id}/status` |

#### users

| Method | Path                   |
| ------ | ---------------------- |
| GET    | `/admin/users/v1`      |
| POST   | `/admin/users/v1`      |
| PATCH  | `/admin/users/v1/{id}` |

## Core API (Java Core team)

The BFF talks to Core only through this contract, so the simulator and the real Java Core are interchangeable. Production calls use mutual TLS (`CORE_TLS_*` settings). The BFF applies per-call timeouts (8 s for creates, 3 s for reads), a circuit breaker for each service and one retry for reads only. Read [CORE_CONTRACT.md](CORE_CONTRACT.md) for the rules and the [Core handover pack](core-handover/README.md) for each service, with examples.

The simulator (`pnpm --filter @rd/bff simulator:dev`) uses its own `coresim` database. It can produce outcomes on demand: the paise part of an amount picks a scenario (`.11` to `.17`, see `bff/src/core/contract/simulator-control.ts`), and the `/_sim` control routes set state directly. The simulator refuses to start with `DEPLOY_ENV=production`.

### Routes

#### aeps

| Method | Path                                       | Purpose                                                    |
| ------ | ------------------------------------------ | ---------------------------------------------------------- |
| GET    | `/v1/aeps/banks`                           | List AePS banks by IIN                                     |
| GET    | `/v1/aeps/agents/{agentId}/authentication` | Get the agent's daily AePS biometric authentication status |
| POST   | `/v1/aeps/agents/{agentId}/authenticate`   | Authenticate the agent for AePS until midnight IST         |

#### agents

| Method | Path                | Purpose                                     |
| ------ | ------------------- | ------------------------------------------- |
| POST   | `/v1/agents/lookup` | Look up a registered agent by mobile or PAN |

#### bbps

| Method | Path                      | Purpose                                                |
| ------ | ------------------------- | ------------------------------------------------------ |
| GET    | `/v1/bbps/categories`     | List BBPS categories                                   |
| GET    | `/v1/bbps/billers`        | Find BBPS billers by category, name or ID              |
| POST   | `/v1/bbps/payments/quote` | Quote the BBPS fee, total debit and payer requirements |
| POST   | `/v1/bbps/bills/fetch`    | Fetch the current bill and payment bounds              |

#### cms

| Method | Path                                     | Purpose                                              |
| ------ | ---------------------------------------- | ---------------------------------------------------- |
| GET    | `/v1/agents/{agentId}/cms/billers`       | List cash collection billers and reference fields    |
| POST   | `/v1/agents/{agentId}/cms/fetch`         | Fetch cash collection reference details              |
| POST   | `/v1/agents/{agentId}/cms/quote`         | Quote the cash collection fee                        |
| POST   | `/v1/agents/{agentId}/cms/payments`      | Create or replay a cash collection payment           |
| GET    | `/v1/agents/{agentId}/cms/payments`      | List cash collections in an inclusive IST date range |
| GET    | `/v1/agents/{agentId}/cms/payments/{id}` | Read current cash collection payment status          |

#### commission

| Method | Path                                       | Purpose                                                            |
| ------ | ------------------------------------------ | ------------------------------------------------------------------ |
| GET    | `/v1/agents/{agentId}/commission/plan`     | Get the agent's current commission and charge slabs                |
| GET    | `/v1/agents/{agentId}/commission/earnings` | Get the agent's commission earned over an inclusive IST date range |

#### devices

| Method | Path                                         | Purpose                                                        |
| ------ | -------------------------------------------- | -------------------------------------------------------------- |
| GET    | `/v1/devices/catalogue`                      | List RD and mATM models with per-unit pricing and availability |
| POST   | `/v1/devices/bookings`                       | Book devices and debit or reserve the wallet                   |
| GET    | `/v1/agents/{agentId}/devices/bookings`      | List the agent's device bookings newest first                  |
| GET    | `/v1/agents/{agentId}/devices/bookings/{id}` | Read the agent's device booking and dispatch history           |

#### dmt

| Method | Path                                      | Purpose                                                               |
| ------ | ----------------------------------------- | --------------------------------------------------------------------- |
| GET    | `/v1/dmt/senders/{mobile}`                | Money-transfer sender by mobile number                                |
| POST   | `/v1/dmt/senders`                         | Register a sender; Core sends an OTP to the customer                  |
| POST   | `/v1/dmt/senders/{mobile}/verify`         | Confirm the customer OTP and activate the sender                      |
| POST   | `/v1/dmt/senders/{mobile}/kyc/otp`        | Start Aadhaar e-KYC by OTP (consent required)                         |
| POST   | `/v1/dmt/senders/{mobile}/kyc/otp/verify` | Confirm the Aadhaar OTP and mark the sender KYC verified              |
| POST   | `/v1/dmt/senders/{mobile}/kyc/biometric`  | Aadhaar e-KYC with a biometric PID block (consent required)           |
| GET    | `/v1/dmt/senders/{mobile}/beneficiaries`  | Beneficiaries of a sender                                             |
| POST   | `/v1/dmt/senders/{mobile}/beneficiaries`  | Add a beneficiary to a sender                                         |
| DELETE | `/v1/dmt/beneficiaries/{id}`              | Delete a beneficiary                                                  |
| GET    | `/v1/dmt/ifsc/{ifsc}`                     | Bank and branch of an IFSC                                            |
| POST   | `/v1/dmt/quote`                           | Customer fee quote for a verification or a transfer (valid 5 minutes) |

#### insurance

| Method | Path                                               | Purpose                                          |
| ------ | -------------------------------------------------- | ------------------------------------------------ |
| POST   | `/v1/agents/{agentId}/insurance/renewals/search`   | Search the insurance renewal report              |
| POST   | `/v1/agents/{agentId}/insurance/lic/fetch`         | Fetch the next payable LIC premium               |
| POST   | `/v1/agents/{agentId}/insurance/lic/quote`         | Quote the LIC service fee                        |
| POST   | `/v1/agents/{agentId}/insurance/lic/payments`      | Create or replay an LIC premium payment          |
| GET    | `/v1/agents/{agentId}/insurance/lic/payments`      | List LIC payments in an inclusive IST date range |
| GET    | `/v1/agents/{agentId}/insurance/lic/payments/{id}` | Read current LIC payment status                  |

#### kyc

| Method | Path                                                                        | Purpose                                                                                |
| ------ | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| GET    | `/v1/agents/{agentId}/kyc`                                                  | Read the agent's KYC status, per-partner status and any open eKYC session              |
| POST   | `/v1/agents/{agentId}/kyc/otp`                                              | Start eKYC: send the Aadhaar OTP and open a session                                    |
| POST   | `/v1/agents/{agentId}/kyc/otp/resend`                                       | Send the Aadhaar OTP again for an open eKYC session                                    |
| POST   | `/v1/agents/{agentId}/kyc/otp/verify`                                       | Verify the Aadhaar OTP; the session then waits for the biometric                       |
| POST   | `/v1/agents/{agentId}/kyc/biometric`                                        | Submit the fingerprint capture and complete eKYC                                       |
| GET    | `/v1/agents/{agentId}/kyc/partners`                                         | List managed agents whose KYC is pending, newest update first                          |
| GET    | `/v1/agents/{agentId}/kyc/record`                                           | Read the agent's captured onboarding data (labelled sections) and document list        |
| GET    | `/v1/agents/{agentId}/kyc/documents/{documentId}`                           | Read one onboarding document as base64 (max 5 MiB decoded)                             |
| GET    | `/v1/agents/{agentId}/kyc/partners/{partnerAgentId}/record`                 | Read the KYC record of an agent the distributor manages                                |
| GET    | `/v1/agents/{agentId}/kyc/partners/{partnerAgentId}/documents/{documentId}` | Read one onboarding document of an agent the distributor manages                       |
| GET    | `/v1/kyc/review-changes`                                                    | Read final KYC review decisions after a cursor in commit order                         |
| GET    | `/v1/kyc/reviews`                                                           | List KYC review summaries                                                              |
| GET    | `/v1/kyc/reviews/{reviewId}`                                                | Read a KYC submission, its documents and any final decision                            |
| GET    | `/v1/kyc/reviews/{reviewId}/documents/{documentId}`                         | Read a verified KYC review document as base64 (max 5 MiB decoded)                      |
| PUT    | `/v1/kyc/reviews/{reviewId}/documents/{documentId}/type`                    | Set the document type on an open KYC review                                            |
| POST   | `/v1/kyc/reviews/{reviewId}/decision`                                       | Record a final KYC review and all document outcomes                                    |
| POST   | `/v1/kyc/reviews/{reviewId}/corrections`                                    | Submit a staff correction on the latest completed review and open a new pending review |
| GET    | `/v1/kyc/reasons`                                                           | List KYC review rejection reason codes and labels                                      |

#### network

| Method | Path                                          | Purpose                                                 |
| ------ | --------------------------------------------- | ------------------------------------------------------- |
| POST   | `/v1/agents/{agentId}/network/members/search` | List FOS members and their credit consent               |
| POST   | `/v1/agents/{agentId}/network/lookup`         | Confirm an agent in another network by ID or mobile     |
| POST   | `/v1/agents/{agentId}/network/quote`          | Quote a wallet transfer                                 |
| POST   | `/v1/agents/{agentId}/network/transfers`      | Create or replay a wallet transfer                      |
| GET    | `/v1/agents/{agentId}/network/transfers`      | List wallet transfers for an inclusive IST date range   |
| GET    | `/v1/agents/{agentId}/network/transfers/{id}` | Read current transfer status and receipt                |
| GET    | `/v1/agents/{agentId}/network/consent`        | Read agent consent for credits from its current manager |
| PUT    | `/v1/agents/{agentId}/network/consent`        | Accept or withdraw network credit consent               |

#### onboarding

| Method | Path                                                                  | Purpose                                                           |
| ------ | --------------------------------------------------------------------- | ----------------------------------------------------------------- |
| POST   | `/v1/onboarding/applications`                                         | Create an onboarding application                                  |
| POST   | `/v1/onboarding/applications/rekyc`                                   | Create a correction application from a final KYC review           |
| GET    | `/v1/onboarding/applications/{applicationId}`                         | Read an application and its current review status                 |
| PUT    | `/v1/onboarding/applications/{applicationId}/sections`                | Replace one application section                                   |
| POST   | `/v1/onboarding/applications/{applicationId}/documents`               | Register verified document bytes                                  |
| POST   | `/v1/onboarding/applications/{applicationId}/pan-check`               | Check PAN status and match the applicant name                     |
| POST   | `/v1/onboarding/applications/{applicationId}/pan-declaration`         | Declare the name to use after a PAN mismatch                      |
| POST   | `/v1/onboarding/applications/{applicationId}/aadhaar-otp`             | Start Aadhaar OTP eKYC                                            |
| POST   | `/v1/onboarding/applications/{applicationId}/aadhaar-otp/resend`      | Reissue the Aadhaar OTP                                           |
| POST   | `/v1/onboarding/applications/{applicationId}/aadhaar-otp/verify`      | Verify Aadhaar OTP and read masked eKYC data                      |
| POST   | `/v1/onboarding/applications/{applicationId}/wallet`                  | Create a hosted identity wallet session                           |
| GET    | `/v1/onboarding/applications/{applicationId}/wallet/{attemptId}`      | Poll the identity wallet session                                  |
| POST   | `/v1/onboarding/applications/{applicationId}/gstin-check`             | Verify the GSTIN saved in the business section                    |
| GET    | `/v1/onboarding/lookups/pincodes/{pincode}`                           | Look up state, district and tehsils                               |
| GET    | `/v1/onboarding/lookups/ifsc/{ifsc}`                                  | Look up the bank and branch for an IFSC                           |
| POST   | `/v1/onboarding/applications/{applicationId}/bank-checks`             | Confirm bank fields and start penny drop                          |
| GET    | `/v1/onboarding/applications/{applicationId}/bank-checks/{attemptId}` | Poll the penny drop result                                        |
| POST   | `/v1/onboarding/applications/{applicationId}/bank-mismatch-consent`   | Record consent for the current penny drop name mismatch           |
| POST   | `/v1/onboarding/applications/{applicationId}/bank-ocr`                | Read bank fields from a registered cheque or passbook             |
| POST   | `/v1/onboarding/applications/{applicationId}/agreement-consent`       | Accept the terms version for the current application              |
| POST   | `/v1/onboarding/applications/{applicationId}/agreement`               | Generate the PDF after the applicant consents                     |
| GET    | `/v1/onboarding/applications/{applicationId}/agreement/{documentId}`  | Read the current agreement PDF                                    |
| POST   | `/v1/onboarding/applications/{applicationId}/esign`                   | Start hosted eSign of the current agreement                       |
| GET    | `/v1/onboarding/applications/{applicationId}/esign/{attemptId}`       | Poll eSign status and signed document metadata                    |
| POST   | `/v1/onboarding/applications/{applicationId}/submit`                  | Submit the application and atomically create a pending KYC review |

#### pg

| Method | Path                                           | Purpose                                                    |
| ------ | ---------------------------------------------- | ---------------------------------------------------------- |
| GET    | `/v1/agents/{agentId}/pg/config`               | Read limits and fee slabs                                  |
| POST   | `/v1/agents/{agentId}/pg/bin`                  | Look up card type and network                              |
| POST   | `/v1/agents/{agentId}/pg/quote`                | Quote the fee and settlement amount                        |
| POST   | `/v1/agents/{agentId}/pg/sessions`             | Create or replay a hosted payment session                  |
| GET    | `/v1/agents/{agentId}/pg/payments`             | List payments in an inclusive IST date range               |
| GET    | `/v1/agents/{agentId}/pg/payments/{id}`        | Read current payment status                                |
| GET    | `/v1/agents/{agentId}/pg/accounts`             | List masked beneficiary accounts                           |
| POST   | `/v1/agents/{agentId}/pg/accounts`             | Register a beneficiary or restart expired OTP verification |
| POST   | `/v1/agents/{agentId}/pg/accounts/{id}/verify` | Verify the beneficiary OTP and activate the account        |
| PUT    | `/v1/agents/{agentId}/pg/accounts/{id}/status` | Activate or deactivate a verified beneficiary              |

#### recharge

| Method | Path                     | Purpose                                        |
| ------ | ------------------------ | ---------------------------------------------- |
| GET    | `/v1/recharge/operators` | List recharge operators for a kind             |
| GET    | `/v1/recharge/circles`   | List recharge circles                          |
| GET    | `/v1/recharge/lookup`    | Detect operator and circle for a mobile number |
| GET    | `/v1/recharge/plans`     | List prepaid plans for an operator and circle  |

#### refunds

| Method | Path                                | Purpose                                                           |
| ------ | ----------------------------------- | ----------------------------------------------------------------- |
| GET    | `/v1/agents/{agentId}/refunds`      | List an agent's refund activity by IST request date, newest first |
| GET    | `/v1/agents/{agentId}/refunds/{id}` | Show an agent's refund and its original transaction               |

#### settlement

| Method | Path                           | Purpose                                                                      |
| ------ | ------------------------------ | ---------------------------------------------------------------------------- |
| GET    | `/v1/settlement/accounts`      | List active settlement accounts, then accounts deleted in the last 90 days   |
| POST   | `/v1/settlement/accounts`      | Add a verified settlement account with a 24-hour payout cooldown             |
| DELETE | `/v1/settlement/accounts/{id}` | Delete an agent's settlement account                                         |
| POST   | `/v1/settlement/quote`         | Quote a settlement verification or payout with fee and GST (valid 5 minutes) |

#### statement

| Method | Path                             | Purpose                                                         |
| ------ | -------------------------------- | --------------------------------------------------------------- |
| GET    | `/v1/agents/{agentId}/statement` | Ledger entries in a time window, newest first, cursor-paginated |

#### subagents

| Method | Path                                                   | Purpose                                                                           |
| ------ | ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| GET    | `/v1/agents/{agentId}/subagents/states`                | List the states and union territories a sub-agent address can use                 |
| GET    | `/v1/agents/{agentId}/subagents`                       | List the sub-agents (FOS) the agent manages, newest first, with search and paging |
| POST   | `/v1/agents/{agentId}/subagents`                       | Create a sub-agent under the managing agent                                       |
| GET    | `/v1/agents/{agentId}/subagents/{subAgentId}`          | Read one sub-agent with its status, services and limit                            |
| PUT    | `/v1/agents/{agentId}/subagents/{subAgentId}/status`   | Activate or deactivate a sub-agent; repeating the same status is a no-op          |
| PUT    | `/v1/agents/{agentId}/subagents/{subAgentId}/services` | Switch services on or off for a sub-agent and optionally set its limit            |

#### transactions

| Method | Path                                         | Purpose                                                                      |
| ------ | -------------------------------------------- | ---------------------------------------------------------------------------- |
| POST   | `/v1/transactions`                           | Create a transaction (201 new, 200 idempotent replay)                        |
| GET    | `/v1/transactions`                           | List transactions by service and update window (up to 31 days), oldest first |
| POST   | `/v1/transactions/{id}/decision`             | Approve, reject or cancel a credit request                                   |
| GET    | `/v1/transactions/changes`                   | Transaction state changes after a cursor, oldest first                       |
| GET    | `/v1/transactions/{id}`                      | Transaction by Core ID                                                       |
| GET    | `/v1/transactions/by-client-ref/{clientRef}` | Transaction by the BFF clientRef (resolves timeouts)                         |

#### upi

| Method | Path                                               | Purpose                                                                           |
| ------ | -------------------------------------------------- | --------------------------------------------------------------------------------- |
| GET    | `/v1/agents/{agentId}/upi/limits`                  | Read the UPI QR cash withdrawal limits, quick amounts and today's usage           |
| POST   | `/v1/agents/{agentId}/upi/quote`                   | Quote the customer fee, agent commission and wallet credit for an amount          |
| POST   | `/v1/agents/{agentId}/upi/collections`             | Create a dynamic UPI QR collection; replaying the same clientRef returns it again |
| GET    | `/v1/agents/{agentId}/upi/collections`             | List the agent's UPI QR collections for an IST date range, newest first           |
| GET    | `/v1/agents/{agentId}/upi/collections/{id}`        | Read one UPI QR collection with its current status                                |
| POST   | `/v1/agents/{agentId}/upi/collections/{id}/cancel` | Cancel a collection that is still waiting for payment; repeating is a no-op       |

#### wallet

| Method | Path                          | Purpose                            |
| ------ | ----------------------------- | ---------------------------------- |
| GET    | `/v1/agents/{agentId}/wallet` | Current wallet balance of an agent |
