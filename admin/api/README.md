# Back-office API

Use Node 22 and the root pnpm version. Apply the BFF migrations to the shared
database as migrator, then apply both reviewed grant files as described in
[the deployment runbook](../../deploy/RUNBOOK.md). On servers the API uses the `admin_app`
role. For development, copy `.env.example` to `.env`: it already points at the
development compose database and Redis. Start with `pnpm --filter @rd/admin-api dev`. `GET /healthz` checks the
process and `GET /readyz` checks Postgres and Redis.

The `@rd/server-kit` workspace package shares password hashing and policy, rotating log files, and graceful shutdown with the BFF.

## Configuration

| Key                                                                           | Value                                                                                       |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `ADMIN_HOST`, `ADMIN_PORT`                                                    | Loopback listener, defaults to `127.0.0.1:3301`                                             |
| `ADMIN_WEB_ORIGIN`                                                            | Exact browser origin, including scheme and non-default port                                 |
| `DATABASE_URL`                                                                | PostgreSQL URL for `admin_app` after migrations and grants                                  |
| `REDIS_URL`                                                                   | Redis URL for sessions and login quotas                                                     |
| `ADMIN_SESSION_PEPPER`                                                        | At least 32 characters for hashing session identifiers                                      |
| `ADMIN_BOOTSTRAP_TOKEN`                                                       | Optional one-time provisioning token, at least 32 characters when set.                      |
| `ADMIN_SESSION_IDLE_SECONDS`, `ADMIN_SESSION_ABSOLUTE_SECONDS`                | 900 and 28800 by default                                                                    |
| `TEMP_CREDENTIAL_TTL_HOURS`                                                   | Lifetime in hours for new temporary passwords, defaults to 24 (1–168)                       |
| `IDENTITY_PEPPER_V1`, `IDENTITY_PEPPER_V2`, `IDENTITY_PEPPER_CURRENT_VERSION` | Match the BFF keyring and current version. The selected key must be at least 32 characters. |
| `DATA_KEY_V1`, `DATA_KEY_V2`, `DATA_KEY_CURRENT_VERSION`                      | Match the BFF data keys (64 hex characters). Needed to read and answer support tickets.     |
| `NODE_ENV`, `LOG_LEVEL`                                                       | Defaults to `development` and `info`                                                        |

`CORE_BASE_URL` enables Core-backed KYC reads. Leave it empty to return 503 for
those routes. When it is set with `DEPLOY_ENV=production`, use HTTPS and set
all three PEM file paths:

- `CORE_TLS_CA_FILE` points to the CA bundle used to verify Core.
- `CORE_TLS_CERT_FILE` points to the admin API client certificate chain.
- `CORE_TLS_KEY_FILE` points to the admin API client private key.

Browser requests send credentials over HTTPS. Writes require
`X-Requested-With: admin` and the exact configured `Origin`. The host-only
`__Host-asid` cookie is Secure, HttpOnly and SameSite=Strict. Login limits are 60
requests per IP and 10 per normalized email in 15 minutes. Five incorrect
password attempts lock the account for one hour.

## Routes and roles

All routes in this table are under `/v1`.

| Routes                                                                                                                                                  | Access                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `POST /login`                                                                                                                                           | Public                                                             |
| `GET /me`, `POST /logout`, `POST /password/change`                                                                                                      | Signed-in staff, including those required to change their password |
| `GET /users`, `POST /users`, `PATCH /users/:id`                                                                                                         | Admin                                                              |
| `GET /agents?mobile=`, `GET /agents/:id`                                                                                                                | Manager, officer, support                                          |
| `POST /agents`, `POST /agents/:id/activate`, `PUT /agents/:id/entitlements`                                                                             | Manager                                                            |
| `PUT /agents/:id/proofs`                                                                                                                                | Manager, officer                                                   |
| `POST /agents/:id/factors/pin/reset`, `POST /agents/:id/factors/tpin/reset`, `POST /agents/:id/password/reset`, `POST /agents/:id/money-cooldown/clear` | Manager, support                                                   |
| `GET /banners`, `POST /banners`, `PATCH /banners/:id`, `DELETE /banners/:id` and the same routes for `/notices`                                         | Manager                                                            |

Temporary passwords are returned on staff creation, agent creation and agent
password reset. They expire after `TEMP_CREDENTIAL_TTL_HOURS` and require a
password change when used. Agent detail and staff management responses expose
`temporaryExpiresAt` as an ISO timestamp or `null`. Agent searches (`GET /agents?mobile=`) accept a 10-digit mobile number or a
10-character PAN (resolved via Core `POST /v1/agents/lookup`) and mask the
mobile number. Agent detail includes the full number, factor state, proof
presence and entitlements. During identity pepper rotation, replace both
existing proofs together to migrate their version.

Errors use `application/problem+json` with a machine-readable code and request
ID. Validation errors can include an `invalidFields` array of field names.
Authentication returns `INVALID_CREDENTIALS` (401), `ACCOUNT_LOCKED` (423), or
`TEMPORARY_PASSWORD_EXPIRED` (401 after a correct temporary password). Protected
routes return `UNAUTHENTICATED` (401), `FORBIDDEN` or
`PASSWORD_CHANGE_REQUIRED` (403). Request checks return `ORIGIN_FORBIDDEN` or
`CSRF_INVALID` (403), `VALIDATION_ERROR` (422), or `RATE_LIMITED` (429). Target
lookups can return `NOT_FOUND` (404). Conflicts (409) include `EMAIL_EXISTS`,
`MOBILE_EXISTS`, `INVALID_AGENT_STATUS`, and `PROOFS_REQUIRE_BOTH`.

## KYC review API

Set `KYC_WEB_ORIGIN` to the separate HTTPS origin for the KYC portal. It uses
the shared staff sign-in and session endpoints. Sign-in from that origin
requires a KYC role or grant. Administrators can set KYC roles in the Users
screen and manage the grant array through the staff API.

Queue, dashboard and report requests each advance one page of the shared Core
review scan. When `syncPending` is true, clients can refresh the list from its
first page to bring the local view up to date. CSV export uses that reporting
data and returns `KYC_SYNC_PENDING` while it advances an unfinished scan.
The dashboard accepts up to 31 inclusive UTC submission days. Reports, CSV,
CRM lookup, and profile lookup accept exact mobile or PAN filtering (`agentMobile`
or mutually exclusive `agentPan`, resolved via Core `POST /v1/agents/lookup`). Raw
PAN values are never stored in local Postgres tables or written unredacted to logs.

For a decision or classification, send a fresh UUID `clientRef` and the
`expectedVersion` from the review detail. Keep the same `clientRef` when
retrying an identical request. Admin-api supplies the signed-in staff ID to
Core. Fetch verified document bytes with the staff session before previewing.

## First admin

Generate a random token with `openssl rand -hex 32`. Set
`ADMIN_BOOTSTRAP_TOKEN` to that value in the SOPS-encrypted admin environment
using `sops --input-type dotenv --output-type dotenv <admin.env.enc>`. Install
the decrypted admin environment using the normal deployment procedure and
restart `admin-api`. With an empty back-office user table, send one HTTPS request.

```sh
curl --fail-with-body --request POST 'https://<admin-api-host>/admin/auth/v1/bootstrap' \
  --header 'Authorization: Bearer <bootstrap-token>' \
  --header 'Content-Type: application/json' \
  --data '{"email":"<admin-email>","name":"<admin-name>","password":"<12–128 character password>"}'
```

A 201 response contains the new admin's ID, email and role. Subsequent requests
with the correct token return 404. Remove `ADMIN_BOOTSTRAP_TOKEN` from the
encrypted admin environment, install the updated environment and restart the
API to unregister the route. Leave the token empty in local deployments,
where the staff fixtures create the admin account.

## Development seed and contract

With `NODE_ENV=development`, run `pnpm --filter @rd/admin-api db:seed` against a
disposable development database. It inserts fictional users with the password
`Fake-backoffice-only!42` and a mandatory password change on first login.
Rerunning leaves existing users and credentials intact.

- `admin@backoffice.example`
- `manager@backoffice.example`
- `officer@backoffice.example`
- `support@backoffice.example`
- `kyc_officer@backoffice.example`
- `kyc_manager@backoffice.example`

Local deployment uses `deploy/local/fixtures.sh` to create these staff
fixtures and `kyc_officer_2@backoffice.example` with the generated `ADMIN_FIXTURE_PASSWORD` and no initial password
change. Use `--reset` to restore them to their fixture state and revoke their
prior sessions. The tool requires `DEPLOY_ENV=test` and the test-auth host
marker.

KYC round-robin assignment only considers enabled users with the `kyc_officer`
role. Reassigning a review to its current officer returns
`409 KYC_OFFICER_UNCHANGED`.

`pnpm --filter @rd/admin-api openapi` updates
[`contracts/admin-api/openapi.json`](../../contracts/admin-api/openapi.json).
`pnpm admin:openapi:check` checks it against the active routes. `pnpm admin:test`
runs unit tests and Postgres 16/Redis 7 integration tests. Integration tests
skip locally if Docker is unavailable and require Docker in CI.
