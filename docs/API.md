# API reference

The project has three HTTP APIs. Their OpenAPI files in `contracts/` are the source of truth for routes and schemas. Open them in an OpenAPI viewer (Swagger Editor or the Redocly VS Code extension).

| API             | Who calls it                                          | Contract                                         | Code                                    | Dev port         |
| --------------- | ----------------------------------------------------- | ------------------------------------------------ | --------------------------------------- | ---------------- |
| Agent BFF       | Portal (`/portal`), agent app (`/app`), SDKs (`/sdk`) | [bff-api](../contracts/bff-api/openapi.json)     | `bff/src`                               | 3001             |
| Back-office API | Back-office web and KYC web (`/admin`)                | [admin-api](../contracts/admin-api/openapi.json) | `admin/api/src`                         | 3301             |
| Core API        | BFF and back-office API; Java Core or the simulator   | [core-api](../contracts/core-api/openapi.json)   | `bff/src/core` (contract and simulator) | 3201 (simulator) |

Routes follow `/{surface}/{domain}/v1/…`. The Core API keeps its own `/v1/…` paths.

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
- **Errors** use `application/problem+json`. The body has a machine-readable `code`, a user-facing `detail`, and a `requestId`. Validation errors (`422 VALIDATION_ERROR`) return `fieldErrors` (field path to message) on the BFF; the back-office API returns `invalidFields` (field names) and, for some rules, `fieldErrors`. On the BFF, `Accept-Language` selects the language for `detail` and `fieldErrors` from its EN/HI message catalogue (`en` or `hi`; the first matching English or Hindi tag wins, defaulting to `en`), and `application/problem+json` responses include `Content-Language` and `Vary: Accept-Language`. Every response carries `X-Request-ID`; use it to find the request in the logs (see "Trace one request" in the [BFF README](../bff/README.md#trace-one-request)).
- **Rate limits** return 429 with `Retry-After`. When the server is overloaded it sheds load with 503 and `Retry-After`.
- **Responses are `no-store`.** Nothing with personal data is cached by the browser.
- **Health.** `GET /healthz` checks that the process is alive. `GET /readyz` checks Postgres and Redis. `/metrics` (Prometheus) is for the reverse proxy and monitoring only.

## Agent BFF

### Sign-in flow

1. `GET /portal/auth/v1/captcha` → a 5-digit image captcha (`{id, image, length, expiresIn}`). `POST /portal/auth/v1/login` with `{mobile, password, captcha: {id, answer}}`.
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

`/sdk/onboarding/v1/*` uses applicant bearer tokens. `GET /sdk/onboarding/v1/config` returns the current published onboarding config, or the version pinned to the applicant's application when called with an application bearer token. For entry, `POST /sdk/onboarding/v1/sessions` takes mobile, PAN and locale (`en` or `hi`) and sends an SMS code; `POST /sdk/onboarding/v1/sessions/{id}/otp/verify` resolves the applicant state (`new`, `draft`, `submitted`, `rejected`, or `registered`) and returns an entry or application token. `POST /sdk/onboarding/v1/resume-sessions` supports identifier-only resume (mobile or PAN), and `GET /sdk/onboarding/v1/sessions/{id}/otp/delivery` reports SMS delivery status for the OTP screen. A new applicant uses the entry token to choose an account type and create an application, which pins the current config version; section writes and bank checks validate against that pinned config. Application tokens expire after 15 minutes without use. See the [onboarding applicant API](../bff/README.md#onboarding-applicant-api-sdkonboardingv1-p8-a2-and-a5).

### Reports

One report route covers every service (`GET /portal/reports/v1/reports`, shared with `/app`). Dates are IST days, up to 31. The list response returns the filters that apply to the chosen service, so the page renders them from the response. A service the agent is not enabled for returns `403 SERVICE_NOT_ENABLED`. CSV export is capped at 5,000 rows. Each service page keeps only its Today list.

## Back-office API

- Staff sign in with email and password (`POST /admin/auth/v1/login`). After five wrong passwords the account is locked for one hour. New and reset accounts get a temporary password that must be changed at first sign-in (`403 PASSWORD_CHANGE_REQUIRED` until then).
- Roles are exact: `admin` does not get the other roles' routes automatically. The role table is in the [back-office API README](../admin/api/README.md).
- Some KYC routes also need a per-user grant set by an admin: `kyc_document_verification` (change a document type; KYC roles only), `kyc_crm_agent` and `kyc_profile_edit`. The last two are checked by grant alone, whatever the role.
- `POST /admin/auth/v1/bootstrap` creates the first admin on an empty server, once, with a one-time token ([first admin](../admin/api/README.md#first-admin)).
- `GET` and `PUT /admin/settings/v1/auth` (admin only, audited) read and set `passwordResetCoolOffMinutes` (0–4320; 0 disables). A null value means the BFF uses `PASSWORD_RESET_COOL_OFF_MINUTES` (default 1440).

## Core API (Java Core team)

The BFF talks to Core only through this contract, so the simulator and Java Core are interchangeable. Production calls use mutual TLS (`CORE_TLS_*`). The BFF applies per-call timeouts (8 s for creates, 3 s for reads), a circuit breaker per service and one retry for reads only. Read [CORE_CONTRACT.md](CORE_CONTRACT.md) for the rules and the [Core handover pack](core-handover/README.md) for examples.

The simulator (`pnpm --filter @rd/bff simulator:dev`) uses its own `coresim` database. The paise part of an amount (`.11` to `.17`, see `bff/src/core/contract/simulator-control.ts`) picks an outcome, and the `/_sim` routes set state directly. It refuses to start with `DEPLOY_ENV=production`.
