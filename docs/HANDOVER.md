# Handover guide

This guide is for engineers taking over the Rudra agent portal. It covers what the system is, how to set it up on a new machine, every command, the local accounts and OTPs, how to test and deploy, and where the deeper documents are.

Everything here was checked from a fresh clone on 27 November 2026 (macOS, Apple silicon). Results are in [Verified commands](#verified-commands).

## Contents

- [What this project is](#what-this-project-is)
- [Architecture](#architecture)
- [Repository map](#repository-map)
- [Prerequisites](#prerequisites)
- [Three ways to run it](#three-ways-to-run-it)
- [Mode 1: frontend only with mock APIs](#mode-1-frontend-only-with-mock-apis)
- [Mode 2: development stack](#mode-2-development-stack)
- [Mode 3: local HTTPS deployment](#mode-3-local-https-deployment)
- [Credentials and OTPs](#credentials-and-otps)
- [Build, test and verify](#build-test-and-verify)
- [Android onboarding SDK](#android-onboarding-sdk)
- [Server deployment](#server-deployment)
- [Secrets](#secrets)
- [Monitoring, load and security testing](#monitoring-load-and-security-testing)
- [Command reference](#command-reference)
- [Troubleshooting](#troubleshooting)
- [Verified commands](#verified-commands)
- [Status and open items](#status-and-open-items)
- [Further reading](#further-reading)

## What this project is

A web portal for retail banking agents (shop owners who offer services to customers) and the tools to run it:

- **Agent portal**: the agent signs in with mobile, password and an SMS OTP or PIN, then uses services: wallet and statement, recharge, bill payments (BBPS), money transfer (DMT), Aadhaar-based cash withdrawal (AePS), settlement to bank, UPI QR cash withdrawal, card payments (PG), cash collection (CMS), credit, insurance renewals, network transfers, sub-agents, reports and support. Most money actions need a 6-digit TPIN. Wallet load requests (credit) and UPI QR collections do not. Each service page has a Today list; one Reports page covers every service with a date range and the filters that service needs. Home shows favourite services (pinned by the agent) and the most used ones first. Bank pickers show bank logos (initials for banks without one). If a money request gets no answer, the page says the outcome is unknown and not to pay again; a pending result offers Check status. API error and outcome dialogs (`ApiOutcomeDialog`) show a support strip with the agent code, masked mobile, IST time, app version, build/release ID and `X-Request-ID` (with a copy button), using localized messages from the BFF (`Accept-Language`: `en` or `hi`).
- **Back-office web**: staff manage agents, entitlements, credentials, versioned onboarding configs, banners, notices, credit, incidents and support tickets.
- **KYC web**: KYC officers and managers review onboarding cases and documents.
- **Android onboarding SDK**: an Android library that a host app embeds to onboard new agents (and re-KYC existing ones) against the BFF. Entry state is decided by the backend after OTP verification, screens and bank/section validation follow the runtime onboarding config, and SMS delivery failures are shown on the OTP screen.

The ledger, money movement and partner integrations (banks, billers, UIDAI and others) belong to **Java Core**, built by another team. This repository talks to Core through a fixed HTTP contract. Until Java Core is ready, a **Core simulator** in this repository implements the same contract, so the whole product runs end to end locally.

The portal is not in production yet. No production servers, domains or keys have been chosen.

Screens: see the [screenshot gallery](SCREENSHOTS.md).

![Agent portal home](screenshots/agent/05-home.webp)

## Architecture

```text
                    Agent browser                      Staff browser
                          │ HTTPS + cookie                  │ HTTPS + cookie
                          ▼                                 ▼
  ┌──────────────────────────────────────┐   ┌───────────────────────────────┐
  │ apps/shell  (portal host, React 18)   │   │ admin/web   kyc/web  (SPAs)    │
  │  loads federated remotes at runtime:  │   └───────────────┬───────────────┘
  │  dashboard, credit, recharge, bbps,   │                   │
  │  dmt, aeps, settlement, upi, pg,      │                   ▼
  │  insurance, cms, network              │   ┌───────────────────────────────┐
  └──────────────────┬───────────────────┘   │ admin/api  (Fastify, :3301)    │
                     │                        │ staff sessions, roles, KYC     │
  Android SDK ──┐    ▼                        └───────┬───────────────┬───────┘
  (bearer)      └► bff  (Fastify, :3001/3002)        │               │
                  sessions, auth, services,          │               │
                  idempotent money requests          │               │
                     │        │                      │               │
            ┌────────┘        └───────┐              │               │
            ▼                         ▼              ▼               │
     Postgres (bff db)          Redis (sessions,  ◄──┘ shared db,    │
     durable records, audit     cache, limits,      own role        │
                                queues, pub/sub)                     │
            ▲                         ▲                              │
            │  bff worker: SMS, email, push, pending-transaction     │
            │  follow-up, Core change feed                           │
                     │                                               │
                     ▼  HTTP contract (mTLS in production)           ▼
          Core simulator (:3201, own coresim db)  ──or──  Java Core (other team)
```

Key points:

- **Micro-frontends.** `apps/shell` owns sign-in, session, routing, navigation and theme. Each service is a separate Rspack Module Federation remote with its own build and subdomain. The shell reads `/config.json` at start-up and loads each remote's `mf-manifest.json` from the URL listed there.
- **BFF (backend for frontend).** `bff/` is the agent API. It keeps sessions in Redis, stores records and an append-only audit log in Postgres, and calls Core for money and ledger data. A money request is saved before Core is called, so a timeout leaves it `pending` and the worker finishes it later. Updates reach the browser over server-sent events.
- **Back-office API.** `admin/api` is a separate service with its own origin, cookie and database role. It shares the Postgres server with the BFF and reads Core for KYC. Admins can edit, diff, publish and roll back versioned onboarding configs (`onboarding_configs`, seeded at version 1 on BFF startup); publishing notifies BFF instances over Redis pub/sub, and each new onboarding or re-KYC application pins the current published version on creation.
- **Security defaults.** Host-only `Secure` and `HttpOnly` cookies (`SameSite=Lax` for the agent portal, `Strict` for the back office), exact-origin CORS, a CSRF header on every write, rate limits, encrypted personal data (AES-256 data keys), peppered hashes for identity proofs, and structured logs that mask personal fields.

More detail: [architecture overview](../ARCHITECTURE.md), [data, scalability and security design](ARCHITECTURE_V2.md), [API reference](API.md), [authentication threat model](THREAT_MODEL_AUTH.md).

## Repository map

pnpm workspace. Packages are named `@rd/<name>`.

| Path                                                                                                                    | Package                          | What it is                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/shell`                                                                                                            | `@rd/shell`                      | Portal host: sign-in, session, layout, routing, remote loading                                                                        |
| `apps/dashboard`, `credit`, `recharge`, `bbps`, `dmt`, `aeps`, `settlement`, `upi`, `pg`, `insurance`, `cms`, `network` | `@rd/<app>`                      | One federated remote per service area                                                                                                 |
| `packages/ui`                                                                                                           | `@rd/ui`                         | Shared React components and theme (MUI based)                                                                                         |
| `packages/tokens`                                                                                                       | `@rd/tokens`                     | Design and brand tokens. Outputs are generated by `pnpm gen:tokens`; do not hand-edit them                                            |
| `packages/api-client`                                                                                                   | `@rd/api-client`                 | Generated RTK Query client and MSW mock handlers from the BFF contract                                                                |
| `packages/platform`                                                                                                     | `@rd/platform`                   | Browser platform code (biometric devices, push and others)                                                                            |
| `packages/history`                                                                                                      | `@rd/history`                    | Shared transaction history components                                                                                                 |
| `packages/config`                                                                                                       | `@rd/config`                     | Shared Rspack, ESLint, Vitest and TypeScript presets, bundle budgets                                                                  |
| `packages/server-kit`                                                                                                   | `@rd/server-kit`                 | Shared server code: password hashing, log files, graceful shutdown                                                                    |
| `bff`                                                                                                                   | `@rd/bff`                        | Agent API, worker, Core simulator, migrations (`bff/drizzle`, `bff/drizzle-sim`)                                                      |
| `admin/api`, `admin/web`                                                                                                | `@rd/admin-api`, `@rd/admin-web` | Back-office API and web app                                                                                                           |
| `kyc/web`                                                                                                               | `@rd/kyc-web`                    | KYC review web app                                                                                                                    |
| `mobile/android`                                                                                                        | Gradle project                   | Android Field SDK kit, onboarding SDK (`:onboarding`, `:onboarding-demo`), and agent app (`:agent:*`)                                 |
| `contracts`                                                                                                             |                                  | OpenAPI contracts for the BFF, back-office and Core APIs                                                                              |
| `deploy`                                                                                                                |                                  | Server runbook, nginx, systemd units, SQL grants, secrets layout, local deployment scripts, monitoring stack                          |
| `e2e`                                                                                                                   |                                  | Playwright browser tests (smoke, visual, and one suite per service against the local deployment)                                      |
| `load`, `security`                                                                                                      |                                  | k6 load tests, OWASP ZAP scans and the dependency audit allowlist                                                                     |
| `deploy/sandbox`                                                                                                        |                                  | Sandbox kit for the Java team (`pnpm sandbox:up`): BFF, worker, back-office API and web apps against `CORE_BASE_URL` or the simulator |
| `scripts`                                                                                                               |                                  | Token generator, release SBOM and dependency audit gate                                                                               |
| `.github/workflows/verify.yml`                                                                                          |                                  | CI: secret scan, formatting and the full gate                                                                                         |

## Prerequisites

Install these once. The versions are the ones the project is tested with.

| Tool                                        | Version                            | Needed for                                     | Install (macOS)                                            |
| ------------------------------------------- | ---------------------------------- | ---------------------------------------------- | ---------------------------------------------------------- |
| Node.js                                     | 22                                 | Everything                                     | `nvm install 22`                                           |
| pnpm                                        | 11.13.1 (pinned in `package.json`) | Everything                                     | `corepack enable` (picks the pinned version)               |
| Git                                         | any recent                         | Clone; keep symlinks enabled                   | Xcode tools                                                |
| Docker                                      | Docker Desktop or Colima           | Postgres, Redis, Mailpit, container tests      | `brew install colima docker`                               |
| gitleaks                                    | 8.x                                | The pre-commit hook refuses commits without it | `brew install gitleaks`                                    |
| nginx, sops, age, openssl                   | Homebrew                           | Local HTTPS deployment only                    | `brew install nginx sops age openssl`                      |
| Playwright Chromium                         | from the lockfile                  | Browser tests                                  | `pnpm --filter @rd/shell exec playwright install chromium` |
| JDK 17, Android SDK 35 (build tools 35.0.0) |                                    | Android SDK only                               | Android Studio; set `ANDROID_HOME`                         |

Then:

```sh
git clone https://github.com/KrShivay/Rudra_Portal.git
cd Rudra_Portal
pnpm install --frozen-lockfile
```

`pnpm install` also points git at the repository's hooks (`.githooks`). The pre-commit hook scans staged files for secrets.

## Three ways to run it

| Mode                       | What runs                                                                                                                | Use it for                              | Needs Docker |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ------------ |
| 1. Frontend with mock APIs | Shell and remotes; the browser answers API calls with MSW mocks                                                          | UI work, fastest start                  | No           |
| 2. Development stack       | Real BFF, worker, simulator and back-office API on your machine, frontends in dev mode                                   | Backend and integration work            | Yes          |
| 3. Local HTTPS deployment  | Production-like: release builds behind nginx on `*.v2.localhost:8443`, launchd services, encrypted config, test fixtures | End-to-end tests, demos, release checks | Yes          |

## Mode 1: frontend only with mock APIs

```sh
pnpm start:v2          # shell on :4200 plus all 12 remotes on :4201–4212
# or
pnpm shell:dev         # shell only
```

Open <http://127.0.0.1:4200/dashboard>. `apps/shell/public/config.json` has `"mockApi": true`, so no backend is needed. Mock values are listed under [Credentials and OTPs](#mode-1-mock-apis).

Add `?apiMockScenario=<name>` to the URL to force a case: `pending-otp`, `pending-pin`, `first-login`, `invalid-credentials`, `captcha-invalid`, `rate-limit`, `otp-expired`, `otp-limit`, `session-expired`, `server-error`. Other query flags reach other states, for example `?agentRoleMock=distributor` for the distributor-only screens (sub-agents, network) and `homeMockScenario`, `statementMockScenario` and `kycMockStatus`. See `packages/api-client/src/mocks.ts`.

The back-office and KYC apps have their own dev servers:

```sh
pnpm --filter @rd/admin-web dev     # http://127.0.0.1:4300 (needs a back-office API, see mode 2)
KYC_MOCK=1 pnpm kyc:web:dev         # http://127.0.0.1:4310 with in-memory mock data
```

KYC mock sign-in: `officer@example.test` or `manager@example.test`, password `kyc-demo`.

## Mode 2: development stack

The real APIs and worker run on your machine from source, with auto-reload. The databases and Redis run in Docker. Use this mode for backend work and API testing. To click through the portal against real APIs, use [mode 3](#mode-3-local-https-deployment): the sign-in cookies are `Secure` and cross-origin, and the browser setup for that is only done there.

**1. Start Postgres, Redis and Mailpit** (`docker-compose.dev.yml`):

```sh
docker compose -f docker-compose.dev.yml up -d
```

| Service                        | Address                                              | Login                                |
| ------------------------------ | ---------------------------------------------------- | ------------------------------------ |
| Postgres (BFF and back office) | `127.0.0.1:5432`, database `bff`                     | `bff` / `local-development-only`     |
| Postgres (Core simulator)      | `127.0.0.1:55433`, database `coresim`                | `coresim` / `local-development-only` |
| Redis                          | `127.0.0.1:6379`                                     | password `local-development-only`    |
| Mailpit                        | SMTP `127.0.0.1:1025`, inbox <http://127.0.0.1:8025> | none                                 |

**2. Create the env files** (fake development values, safe to use as they are):

```sh
cp bff/.env.example bff/.env
cp bff/.env.simulator.example bff/.env.simulator
cp admin/api/.env.example admin/api/.env
```

**3. Create the databases and fictional accounts:**

```sh
pnpm --filter @rd/bff db:migrate
pnpm --filter @rd/bff sim:migrate
pnpm --filter @rd/bff db:seed          # agents 9000000001–9000000003
pnpm --filter @rd/admin-api db:seed    # back-office staff
```

**4. Start the services**, one terminal each:

```sh
pnpm --filter @rd/bff simulator:dev    # Core simulator   http://127.0.0.1:3201/readyz
pnpm bff:dev                           # agent API (BFF)  http://127.0.0.1:3001/readyz
pnpm --filter @rd/bff worker:dev       # worker           http://127.0.0.1:9401/metrics
pnpm --filter @rd/admin-api dev        # back-office API  http://127.0.0.1:3301/readyz
```

Each `/readyz` returns 200 when the service can reach Postgres and Redis. `/healthz` only checks that the process is up. The frontends from [mode 1](#mode-1-frontend-only-with-mock-apis) (`pnpm start:v2`, admin web, KYC web) run next to these.

**5. Try the API.** Writes need the CSRF header and the configured origin (`PORTAL_ORIGIN` in `bff/.env`, `http://localhost:3000` by default):

```sh
curl -s http://127.0.0.1:3001/portal/auth/v1/captcha        # returns {id, image, length: 5, expiresIn}; enter the 5 digits in the login body
```

Then call `POST /portal/auth/v1/login` (with `-H 'Origin: http://localhost:3000' -H 'X-Requested-With: portal'`), `GET /portal/auth/v1/2fa` and `POST /portal/auth/v1/2fa/pin/verify` with a cookie jar (`-c jar -b jar`). For the back-office API on port 3301 use `-H 'Origin: https://admin.v2.localhost:8443' -H 'X-Requested-With: admin'` (the `ADMIN_WEB_ORIGIN` in `admin/api/.env`). Seeded staff first get `mustChange: true` from `/admin/auth/v1/me`, and other routes return `403 PASSWORD_CHANGE_REQUIRED` until `POST /admin/auth/v1/password/change`. The request bodies are in the [API reference](API.md#sign-in-flow) and the [BFF contract](../contracts/bff-api/openapi.json).

Stop the containers with `docker compose -f docker-compose.dev.yml down`. Data stays in Docker volumes. Add `-v` to delete it.

## Mode 3: local HTTPS deployment

This builds release packages and runs them the way the servers will: nginx with TLS in front, two BFF instances, the worker, the simulator, the back-office API, encrypted configuration and test-only fixture accounts. Nothing needs `sudo`. All state lives in `~/.rudra-local` (override with `LOCAL_ROOT`). It uses its own Docker containers (`v2-local-postgres` on 55432, `v2-local-redis` on 56379, `v2-local-mailpit` on 51025/58025) and does not touch the development stack.

### Before the first run

- Install nginx, sops, age and openssl (see [Prerequisites](#prerequisites)).
- Clone the repository somewhere under your home folder. Colima shares only your home folder with Docker, and `pnpm deploy:check` fails for checkouts elsewhere (for example `/tmp`).
- The scripts find Node 22 and nginx on their own: `node` on your `PATH` if it is version 22, then nvm's Node 22, then Homebrew's `node@22`. To choose a different one, export `NODE_BIN` (and `NGINX_BIN` for nginx) before running the `deploy:local:*` commands. The launchd services keep the Node path of the deploy that created them.
- `up.sh` also needs `python3` and `curl`. Postgres and Redis must not use 5432 or 6379 (those belong to the development stack).
- With Colima, `pnpm deploy:local:vm` starts the VM with 2 CPUs and 8 GiB memory. Skip it with Docker Desktop.

### Up, deploy, status, down

```sh
pnpm deploy:local:up          # first bootstrap: age key, local CA and TLS certificate,
                              # encrypted secrets, Postgres/Redis/Mailpit containers, roles
pnpm deploy:local:deploy      # build every app and API, migrate, start services, create fixtures
pnpm deploy:local:status      # what is running (exits with an error while the stack is stopped)
pnpm deploy:local:down        # stop services, nginx and containers (data is kept)
```

`deploy:local:up` is safe to run again. It reuses the existing key, certificates and secrets. Run `deploy:local:deploy` again after code changes; each run is a new release. Activation keeps the newest `KEEP_RELEASES` releases (plus `current` and `previous`) and prunes older ones across the portal, BFF, admin and KYC services.

| URL                                   | What                      |
| ------------------------------------- | ------------------------- |
| <https://portal.v2.localhost:8443>    | Agent portal              |
| <https://admin.v2.localhost:8443>     | Back-office web           |
| <https://kyc.v2.localhost:8443>       | KYC web                   |
| <https://api.v2.localhost:8443>       | Agent BFF                 |
| <https://admin-api.v2.localhost:8443> | Back-office API           |
| <http://127.0.0.1:58025>              | Mailpit (captured emails) |

`*.localhost` names resolve to your machine without editing `/etc/hosts`. The certificate comes from a local CA in `~/.rudra-local/ca`. The browser warns until you trust it. To trust it (optional):

```sh
security add-trusted-cert -d -r trustRoot -k "$HOME/Library/Keychains/login.keychain-db" ~/.rudra-local/ca/ca.pem
```

### Other local deployment commands

| Command                                   | What it does                                                               |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| `pnpm deploy:local:rollback`              | Switch back to the previous release (needs two deployed releases)          |
| `pnpm deploy:local:credentials`           | Print fixture logins and the generated passwords, PIN and TPIN             |
| `pnpm deploy:local:otp <mobile\|email>`   | Print the newest unread OTP for a fixture mobile or `@example.test` email  |
| `bash deploy/local/fixtures.sh --reset`   | Reset fixture agents and staff to their starting state (signs them out)    |
| `pnpm backup:local` / `pnpm drill:local`  | Back up the local databases / run a restore drill                          |
| `bash deploy/local/down.sh --purge --yes` | **Deletes** the local deployment: containers, volumes and `~/.rudra-local` |

The scripts are bash. Run them through `pnpm` or `bash`; do not `source` them from zsh. Most accept `--dry-run` when called directly. The full procedure is in the [runbook](../deploy/RUNBOOK.md#local-deployment-macos-no-sudo).

## Credentials and OTPs

All accounts below are fictional and exist only in local databases. Never create them on a real server, and never reuse these values.

### Mode 1 (mock APIs)

| What                                         | Value                                                                 |
| -------------------------------------------- | --------------------------------------------------------------------- |
| Mobile and password                          | Anything                                                              |
| SMS OTP, PIN at sign-in                      | `123456`                                                              |
| Web PIN (PIN change or password recovery)    | `246810`                                                              |
| TPIN (money actions and recovery)            | `135790`                                                              |
| Identity proofs for password or PIN recovery | PAN `ABCDE1234F`, date of birth `1990-01-01`                          |
| KYC web (`KYC_MOCK=1`)                       | `officer@example.test` or `manager@example.test`, password `kyc-demo` |

### Mode 2 (development stack)

Created by the two `db:seed` commands. Running them again does not change existing accounts.

| Account                                                                                        | Password                   | State                                     |
| ---------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------- |
| Agent `9000000001`                                                                             | `Fake-development-only!42` | Active. PIN `246810`, TPIN `135790`       |
| Agent `9000000002`                                                                             | `Fake-development-only!42` | First login: must set PIN and TPIN        |
| Agent `9000000003`                                                                             | `Fake-development-only!42` | Suspended                                 |
| `admin@`, `manager@`, `officer@`, `support@`, `kyc_officer@`, `kyc_manager@backoffice.example` | `Fake-backoffice-only!42`  | Must change the password at first sign-in |

Password recovery requires SMS OTP, the web PIN or TPIN, and PAN or date of birth. After recovery, the agent must sign in again and set up an app PIN on a newly bound device. TPIN-protected payments are paused for 24 hours by default. Back-office admins can adjust the duration in Security settings.

**OTPs in this mode.** The development BFF uses a fake SMS sender that logs only a masked number, so you cannot read SMS OTPs. Sign in with the PIN (`9000000001`, PIN `246810`). Emails (onboarding email OTPs) are captured in Mailpit at <http://127.0.0.1:8025>. To work with SMS OTPs, use mode 3.

### Mode 3 (local HTTPS deployment)

Passwords, PIN and TPIN are generated during `deploy:local:up` and stored encrypted in `~/.rudra-local/secrets`. Print them with:

```sh
pnpm deploy:local:credentials
```

| Account                                                                                                | Kind  | State                                                                                                                          |
| ------------------------------------------------------------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------ |
| `9999000001`                                                                                           | Agent | First login: must change password and set PIN and TPIN                                                                         |
| `9999000002`                                                                                           | Agent | Ready: use this one for normal testing (₹50,000 opening balance; PG Intra FT recipient: `9999000006`)                          |
| `9999000003`                                                                                           | Agent | PIN locked                                                                                                                     |
| `9999000004`                                                                                           | Agent | TPIN cooldown (money blocked for a while)                                                                                      |
| `9999000005`                                                                                           | Agent | Disabled                                                                                                                       |
| `9999000006`                                                                                           | Agent | Distributor with seeded sub-agents & approved KYC: use for sub-agent, network transfer, partner KYC, and PG Intra FT recipient |
| `admin@backoffice.example`                                                                             | Staff | Admin                                                                                                                          |
| `manager@backoffice.example`, `officer@backoffice.example`, `support@backoffice.example`               | Staff | Back-office roles                                                                                                              |
| `kyc_officer@backoffice.example`, `kyc_officer_2@backoffice.example`, `kyc_manager@backoffice.example` | Staff | KYC web roles                                                                                                                  |

Agents use `TEST_FIXTURE_PASSWORD`, `TEST_FIXTURE_PIN` and `TEST_FIXTURE_TPIN`. All staff share `ADMIN_FIXTURE_PASSWORD`.

**Money-flow test triggers (local deploy).**

- **PG hosted checkout & Add Funds**: served over HTTPS at `https://api.v2.localhost:8443/_sim/pg/...` via `SIM_PUBLIC_ORIGIN`.
- **DMT**: `SIM_DMT_CONFIG` requires `address`, `dateOfBirth` and `pincode` on sender registration; beneficiary accounts ending in `73` trigger a split batch (`pending` → `success` + `failure`).
- **AePS**: `Dawn Bank` (`900004`) requires customer OTP (`123456`), per-transaction agent capture and eKYC; a withdrawal with Aadhaar ending in `0013` (e.g. `999900000013`) declines (`PARTNER_DECLINED`) and returns the UPI cash-withdrawal handoff.

**Getting an OTP.** The local deployment does not send real SMS. OTPs for fixture mobiles go to a private test inbox in Redis. Request the OTP in the portal first, then:

```sh
pnpm deploy:local:otp 9999000002
```

It prints the code and its remaining lifetime. Each code can be read once. OTPs last 5 minutes and can be resent after 30 seconds, at most 3 sends per sign-in attempt.

**Onboarding test contacts** (Android SDK against the local deployment): mobiles `99991xxxxx` and emails ending in `@example.test` go to the same test inbox. `pnpm deploy:local:otp 9999123401` or `pnpm deploy:local:otp name@example.test` prints the code (Aadhaar OTP in the simulator is always `123456`). The device test (`pnpm test:onboarding:emulator`) reads the same inbox through an OTP relay (`mobile/android/onboarding/scripts/otp-relay.mjs`). Emails to any other address are delivered to Mailpit (<http://127.0.0.1:58025>).

**Temporary passwords** (admin-created or reset agents and staff): the back-office API never returns the temporary password in the response or shows it on screen. When `TEST_AUTH_ENABLED=true` and `DEPLOY_ENV=test`, the worker writes the temporary password to the test inbox under the recipient's UUID (`node --import tsx src/tools/test-inbox.ts <user-or-agent-uuid>` in `bff/`, single-use), and emails also appear in Mailpit (<http://127.0.0.1:58025>, or <http://127.0.0.1:8025> in dev compose).

**Sessions.** Every deployed browser suite (`pnpm test:*:local`) resets the fixtures when it starts, and most suites again before each test. A reset signs out anyone using those accounts. Do not run suites while someone is testing by hand.

## Build, test and verify

```sh
pnpm verify            # everything CI runs: Prettier check + the full v2 gate
pnpm verify:v2         # the gate without Prettier
pnpm format            # fix formatting
```

`verify:v2` runs, in order: BFF typecheck, lint and tests; frontend typecheck, lint, tests and production builds; API client check; back-office API and web; KYC web; and the contract checks. The BFF and back-office tests start Postgres 16 and Redis 7 in Docker (Testcontainers). Without Docker they skip; in CI they must run.

Smaller loops:

| Command                                                                       | Runs                                                         |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `pnpm --filter @rd/<name> test`                                               | One package's unit tests (Vitest)                            |
| `pnpm bff:test`, `pnpm admin:test`                                            | BFF / back-office API tests                                  |
| `pnpm frontend:typecheck`, `frontend:lint`, `frontend:test`, `frontend:build` | All frontend packages                                        |
| `pnpm frontend:budget`                                                        | Bundle size budgets (after a build)                          |
| `pnpm api:check`, `pnpm core:check`, `pnpm admin:openapi:check`               | Contracts and generated clients are in sync                  |
| `pnpm verify:release`                                                         | `verify` plus the release SBOM and the dependency audit gate |

Browser tests (Playwright):

| Command                                   | Against                                                                                                                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:v2:smoke`                      | Dev servers with mock APIs                                                                                                                                                                              |
| `pnpm test:visual`                        | Screenshot comparison of key screens                                                                                                                                                                    |
| `pnpm test:deploy:local`                  | Local deployment: direct visits, 404s, sign-in                                                                                                                                                          |
| `pnpm test:v2:local`                      | Local deployment: agent sign-in, OTP, PIN, recovery                                                                                                                                                     |
| `pnpm test:admin:local`, `test:kyc:local` | Local deployment: back-office and KYC web                                                                                                                                                               |
| `pnpm test:<service>:local`               | One service: `credit`, `recharge`, `bbps`, `dmt`, `aeps`, `settlement`, `dashboard`, `support`, `profile`, `devices`, `onboarding`, `subagents`, `upi`, `pg`, `insurance`, `cms`, `network`             |
| `pnpm test:journeys:local`                | Local deployment: unreliable-connection and session-expiry journeys, and the efficiency baseline (`e2e/journeys/efficiency-baseline.json`; fails when clicks, keystrokes or typed fields grow over 10%) |
| `pnpm test:layout:local`                  | Local deployment: 320/360/390 px widths and 200% text                                                                                                                                                   |

CI (`.github/workflows/verify.yml`) runs on every push and pull request: a gitleaks scan of the new commits, `pnpm deploy:check` (with shellcheck), `pnpm format:check`, `pnpm verify:v2`, the audit gate test, the release SBOM (uploaded as an artifact), `pnpm audit:gate`, a check that the BFF contract is regenerated, and `pnpm test:v2:smoke`.

## Android onboarding SDK

Part of the `mobile/android` Gradle project. `:onboarding` is the library (Kotlin, Jetpack Compose, min SDK 24, target 35). `:onboarding-demo` is a host app for trying both journeys.

```sh
cd mobile/android
./gradlew :onboarding:testDebugUnitTest :onboarding-demo:assembleDebug :onboarding:assembleRelease :onboarding:lint
```

| Output           | Path                                                                |
| ---------------- | ------------------------------------------------------------------- |
| Demo APK         | `onboarding-demo/build/outputs/apk/debug/onboarding-demo-debug.apk` |
| Release AAR      | `onboarding/build/outputs/aar/onboarding-release.aar`               |
| Unit test report | `onboarding/build/reports/tests/testDebugUnitTest/index.html`       |

The demo app's "Fake backend" switch needs no server. Use code `123456` for every challenge and Aadhaar `234567890124`. The "Local deploy" switch talks to the BFF of the local HTTPS deployment. `pnpm test:onboarding:emulator` runs the device journey on a connected device or emulator. How a host app embeds the SDK, the result types and the device setup are in the [SDK README](../mobile/android/onboarding/README.md).

## Server deployment

No servers exist yet. The plan is one web/app server (nginx, two BFF instances, the worker, the back-office API, Redis) and a separate private Postgres server with backups. The [deployment runbook](../deploy/RUNBOOK.md) is the step-by-step guide. In short:

1. Provision the servers, users, `systemd` units (`deploy/systemd`), nginx sites (`deploy/nginx`), database roles and grants (`deploy/sql`). Production uses separate migrator and application database roles.
2. Create an age key for the operators and the server, put the public key in `.sops.yaml`, and write the encrypted environment files in `deploy/secrets/` (see [Secrets](#secrets)).
3. Run `pnpm deploy:check`, then deploy the BFF with `bash deploy/scripts/deploy-bff.sh` and the portal frontends with `bash deploy/scripts/deploy-frontend.sh` (both take `--dry-run`; `DEPLOY_HOST` must be set). The server decrypts the config, migrates, switches the release and restarts the two BFF ports one at a time, checking `/readyz`. There is no script for the back-office API, back-office web and KYC web yet: follow "Back-office service" in the runbook (package with `deploy/scripts/package-bff.mjs`, write each web app's `config.json`).
4. After any migration that adds tables, run `deploy/sql/runtime-grants.sql` and `deploy/sql/admin-runtime-grants.sql`. Install `audit-partitions.timer` for the monthly audit partitions. After releases that need it, run `pnpm --filter @rd/bff db:reseal-slips` (see the runbook).
5. Create the first admin through `POST /admin/auth/v1/bootstrap` with a one-time token (see the [back-office API README](../admin/api/README.md#first-admin)).
6. Production must never run the Core simulator or enable test auth. Core is reached over mutual TLS.

The runbook also covers rollback, secret rotation, test-server auth, backups and logs.

## Secrets

- **Nothing secret is in git.** All values in `.env.example` files and `docker-compose.dev.yml` are fake development values.
- **Servers** get their configuration from SOPS-encrypted files (`deploy/secrets/*.env.enc`), decrypted on the server with an age key. `.sops.yaml` holds a deliberately invalid recipient until an operator replaces it. The full key inventory and procedure are in [deploy/secrets/README.md](../deploy/secrets/README.md).
- **The local deployment** generates its own age key and secrets in `~/.rudra-local/secrets`. They never leave your machine.
- **Browsers** only get the public `config.json` (API URL, remote URLs, flags).
- **Guards.** The pre-commit hook and CI run gitleaks. Deploys fail if a built frontend contains anything that looks like a secret. Never bypass the hook with `--no-verify`. To mark a reviewed fake value in a test, add `// gitleaks:allow` on that line.

## Monitoring, load and security testing

| What                                | Command                                                                                                                                    | Details                                                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prometheus, Grafana, Jaeger (local) | `docker compose -f deploy/ops/compose.yml up -d`                                                                                           | [deploy/ops/README.md](../deploy/ops/README.md). Grafana <http://127.0.0.1:3000> (`admin` / `admin`), Prometheus :9090, Jaeger :16686                            |
| Load tests (k6)                     | `LOAD_SEED_ALLOW=local pnpm load:seed`, then `pnpm load:smoke` / `load:peak` / `load:soak`, then `LOAD_SEED_ALLOW=local pnpm load:cleanup` | [load/README.md](../load/README.md). Peak and soak need 8 GiB for Docker and raised rate limits and nginx limits on the local deployment (listed in that README) |
| Security scans (OWASP ZAP)          | `pnpm sec:baseline`, `pnpm sec:active`                                                                                                     | [security/triage.md](../security/triage.md)                                                                                                                      |
| Dependency audit                    | `pnpm audit:gate`                                                                                                                          | Exceptions with expiry dates in `security/audit-allowlist.json`                                                                                                  |
| Release SBOM                        | `pnpm sbom:release`                                                                                                                        | CycloneDX files in `release/sbom/`                                                                                                                               |

All of these run against the local HTTPS deployment, not against real servers.

## Command reference

Run from the repository root unless noted.

| Command                                                            | What it does                                              |
| ------------------------------------------------------------------ | --------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                                   | Install dependencies exactly as locked                    |
| `pnpm start:v2`                                                    | Shell and all remotes in dev mode (ports 4200–4212)       |
| `pnpm shell:dev`                                                   | Shell only                                                |
| `pnpm bff:dev`                                                     | BFF API on :3001 (reads `bff/.env`)                       |
| `pnpm --filter @rd/bff worker:dev`                                 | Worker: SMS, email, push, transaction follow-up           |
| `pnpm --filter @rd/bff simulator:dev`                              | Core simulator on :3201 (reads `bff/.env.simulator`)      |
| `pnpm --filter @rd/bff db:migrate`                                 | Apply BFF database migrations                             |
| `pnpm --filter @rd/bff sim:migrate`                                | Apply simulator database migrations                       |
| `pnpm --filter @rd/bff db:seed`                                    | Create the fictional development agents                   |
| `pnpm --filter @rd/bff db:generate`                                | Generate a migration from schema changes (review the SQL) |
| `pnpm --filter @rd/admin-api dev`                                  | Back-office API on :3301 (reads `admin/api/.env`)         |
| `pnpm --filter @rd/admin-api db:seed`                              | Create the fictional development staff                    |
| `pnpm --filter @rd/admin-web dev`                                  | Back-office web on :4300                                  |
| `pnpm kyc:web:dev`                                                 | KYC web on :4310 (`KYC_MOCK=1` for mock data)             |
| `pnpm verify`                                                      | Full CI gate                                              |
| `pnpm format` / `pnpm format:check`                                | Prettier                                                  |
| `pnpm gen:tokens`                                                  | Regenerate design token outputs                           |
| `pnpm api:generate` / `api:check`                                  | Regenerate / check the BFF client and mocks               |
| `pnpm core:generate` / `core:check`                                | Regenerate / check the Core contract                      |
| `pnpm deploy:local:vm`                                             | Start or resize the Colima VM                             |
| `pnpm deploy:local:up` / `deploy` / `status` / `down` / `rollback` | Local HTTPS deployment lifecycle                          |
| `pnpm deploy:local:credentials`                                    | Print local fixture logins                                |
| `pnpm deploy:local:otp <mobile\|email>`                            | Print the newest OTP for a fixture mobile or test email   |
| `pnpm backup:local` / `drill:local`                                | Local backup / restore drill                              |
| `pnpm deploy:check`                                                | Static checks of the deployment scripts and config        |
| `pnpm test:v2:smoke`, `test:visual`, `test:*:local`                | Playwright suites                                         |
| `pnpm test:onboarding:emulator`                                    | Android device journey                                    |
| `pnpm load:*`, `pnpm sec:*`                                        | Load and security testing                                 |
| `pnpm sbom:release`, `audit:gate`, `verify:release`                | Release evidence                                          |

## Troubleshooting

| Symptom                                                                         | Cause and fix                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nginx or Node executable missing` or `Node 22 required` from `deploy:local:up` | Node 22 or nginx was not found. Install them (`nvm install 22` or `brew install node@22`, `brew install nginx`) or export `NODE_BIN` / `NGINX_BIN`                                                                                                                                                                                            |
| `Missing prerequisite: sops` (or age, openssl, python3, curl)                   | Install it with Homebrew                                                                                                                                                                                                                                                                                                                      |
| `Docker daemon unavailable`                                                     | Start Docker: `colima start` (or `pnpm deploy:local:vm`), or open Docker Desktop                                                                                                                                                                                                                                                              |
| `pnpm deploy:check` fails with `pread() ... failed (21: Is a directory)`        | The checkout is outside your home folder, which Colima does not share with Docker. Clone under `~`                                                                                                                                                                                                                                            |
| Browser shows a certificate warning on `*.v2.localhost:8443`                    | Expected with the local CA. Trust `~/.rudra-local/ca/ca.pem` (see [mode 3](#up-deploy-status-down)) or click through                                                                                                                                                                                                                          |
| `deploy:local:otp` prints `No unread OTP`                                       | Request the OTP in the portal first. Each code can be read once and lasts 5 minutes                                                                                                                                                                                                                                                           |
| Signed out with "session expired" while testing by hand                         | A browser suite (`pnpm test:*:local`) reset the fixtures. Sign in again; do not run suites while testing by hand                                                                                                                                                                                                                              |
| `Admin API startup failed` in development                                       | `admin/api/.env` is missing or points at the wrong database or Redis. Copy it again from `admin/api/.env.example`                                                                                                                                                                                                                             |
| `/readyz` returns 503                                                           | Postgres or Redis is not running or not reachable. Check `docker ps` and the URLs in the `.env` file                                                                                                                                                                                                                                          |
| Port already in use (5432, 6379, 3001, 4200 …)                                  | Another process is using it. Find it with `lsof -iTCP:<port> -sTCP:LISTEN`. Docker Compose names the project after the folder, so a second clone in a folder with a different name starts a second stack on the same ports. Stop the other stack, or attach to it with `docker compose -p <its-project-name> -f docker-compose.dev.yml up -d` |
| A frontend test times out only when the whole suite runs                        | Run that package alone (`pnpm --filter @rd/<app> test`). Tests default to a 15-second timeout because of parallel load                                                                                                                                                                                                                        |
| `deploy:local:rollback` refuses                                                 | There is no earlier release. Deploy twice before testing rollback                                                                                                                                                                                                                                                                             |
| Start the local deployment from scratch                                         | `bash deploy/local/down.sh --purge --yes` (**deletes** all local deployment data), then `pnpm deploy:local:up` and `pnpm deploy:local:deploy`                                                                                                                                                                                                 |

Logs: development services print to the terminal. The local deployment writes logs to `~/.rudra-local/logs`. Every API response has an `X-Request-ID`; search the logs for it (see "Trace one request" in the [BFF README](../bff/README.md#trace-one-request)).

## Verified commands

A fresh clone of this repository was checked on 27 November 2026 on macOS (Apple silicon) with Node 22.23, pnpm 11.13.1, Docker 29.5 on Colima (2 CPUs, 8 GiB), JDK 17 and Android SDK 35.

| Area                                  | Commands                                                                                                                                                                                                         | Result                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Install                               | `pnpm install --frozen-lockfile`                                                                                                                                                                                 | Pass                                                                                                                   |
| Gates                                 | `format:check`, `bff:*` (850 tests), `frontend:typecheck`, `frontend:lint`, `frontend:build`, `frontend:budget`, `api:check`, `admin:*` (148 tests), `admin:web:*`, `kyc:web:*`, `core:check`, `test:audit-gate` | Pass                                                                                                                   |
| Frontend tests                        | `frontend:test`                                                                                                                                                                                                  | Two tests timed out under parallel load (passed alone). Fixed by the 15-second default timeout; see the re-check below |
| Deployment checks                     | `deploy:check`                                                                                                                                                                                                   | Pass when the checkout is under the home folder                                                                        |
| Development stack                     | `docker compose up`, `db:migrate`, `sim:migrate`, `db:seed`, admin `db:seed`, `simulator:dev`, `bff:dev`, `worker:dev`, admin API `dev`; PIN sign-in through the API                                             | Pass (the admin API needed the `.env.example` fix now in the repository)                                               |
| Frontends                             | `start:v2` (13 apps, ports 4200–4212), admin web (4300), KYC web (4310)                                                                                                                                          | Pass                                                                                                                   |
| Local HTTPS deployment                | `deploy:local:vm`, `up`, `deploy`, `status`, `credentials`, `otp`, `rollback`, `backup:local`, `down`; all 5 HTTPS sites                                                                                         | Pass                                                                                                                   |
| Browser tests on the local deployment | `test:deploy:local` 11/11, `test:v2:local` 20/20, `test:admin:local` 7/7, `test:kyc:local` 11/11, `test:credit:local` 14/14, `test:onboarding:local` 6/7                                                         | Pass, except one onboarding test on a rerun (stale re-KYC binding). Fixed in the fixture reset                         |
| Android                               | `./gradlew :onboarding:testDebugUnitTest :demo:assembleDebug :onboarding:assembleRelease lint`                                                                                                                   | Pass (APK and AAR built)                                                                                               |
| Android device journey                | `test:onboarding:emulator`                                                                                                                                                                                       | Not run: no device connected                                                                                           |
| Script syntax                         | `bash -n` on all deployment, load and security scripts; `--dry-run` of the local scripts                                                                                                                         | Pass                                                                                                                   |

Load tests (`load:peak`, `load:soak`) and ZAP active scans were not run in this check.

**Re-check after the fixes** (same day, fresh clone of commit `1040e48` under the home folder, `NODE_BIN` and `NGINX_BIN` unset, following this guide):

| Area                                                                                                                                                   | Result  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| `pnpm install --frozen-lockfile`, `pnpm verify` (including `frontend:test`), `pnpm deploy:check`                                                       | Pass    |
| Development stack with the three env files copied unedited; agent PIN sign-in and staff sign-in through the APIs; all frontends                        | Pass    |
| Local HTTPS deployment: `up`, `deploy`, `status`, `credentials`, `otp`, all HTTPS sites and Mailpit, `down`. Node 22 and nginx found automatically     | Pass    |
| `test:deploy:local` 11/11, `test:v2:local` 20/20, `test:admin:local` 7/7, `test:kyc:local` 11/11, `test:onboarding:local` 7/7, each run twice in a row | Pass    |
| Every command, link and path quoted in this guide                                                                                                      | Present |

**Milestone run on 28 November 2026** (commit `63c5448c`, local release `20261128T084807Z`):

| Area                                                                        | Result                                                                                                                                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy:local:status`, `deploy:local:deploy`                                | Pass                                                                                                                                                                    |
| All 23 deployed suites (`test:*:local`, including journeys, layout and KYC) | Pass: 167 tests, no failures or reruns                                                                                                                                  |
| `test:visual`                                                               | 256 passed, 14 skipped (back-office and KYC specs need `E2E_TARGET=local-deploy`), 2 failed: DMT success result on mobile, a test-only scroll issue fixed in `92a542fe` |

**Android on 2 December 2026** (same local release): `test:onboarding:emulator` with `ONBOARDING_DEVICE` set to a Samsung SM-A536E over ADB TCP passed twice (1/1 each, about 31 s). On the `Pixel_9_Pro` emulator (API 36) it passed on the second run; the first run timed out waiting for the OTP field (emulator start-up). `scripts/capture-screenshots.sh` captured all 37 SDK screens in English and Hindi on the phone.

**Milestone run on 3 December 2026** (device and location context, commit `e0fe59a0` plus the runner fixes; local releases `20261203T045849Z` and `20261203T070049Z`):

| Area                                                         | Result                                                                                                                                                                                        |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy:local:deploy`; BFF migration 0038, simulator 0020    | Pass                                                                                                                                                                                          |
| All 23 deployed suites and `test:a11y:local`                 | Pass. Five suites first failed on test selectors that had not followed the PAN search, plain network error copy and service-tile changes; specs updated. a11y: 118 passed, 0 serious/critical |
| `test:visual`                                                | Pass after the same selector updates (mobile tiles use short labels such as "Bills" and "Transfer")                                                                                           |
| `test:onboarding:emulator` on the Samsung SM-A536E (ADB TCP) | Pass twice (4/4 each). Keep the phone awake (`adb shell svc power stayon true`); a sleeping phone drops off ADB                                                                               |
| `LocationDisclosureDeviceTest`, SDK screenshots              | Pass with location permission revoked; disclosure and mock-location screens checked in English and Hindi                                                                                      |

## Status and open items

- **Not in production.** Hosting, domains, certificates, keys and backups are still to be chosen. Module, package and route names can still change.
- **Java Core.** The BFF and back-office API run against the simulator. The Java team implements [the Core contract](CORE_CONTRACT.md) (draft.30) using the [handover pack](core-handover/README.md) and the [sandbox kit](../deploy/sandbox/README.md). Check a Core build with the contract suite (see the [API reference](API.md#keeping-contracts-in-sync)).
- **Real providers.** Email has a working SMTP sender; production needs an SMTP server and its credentials. SMS and push (Firebase) are interfaces with fake or test implementations only; their vendor adapters and credentials are still to do.
- **Capacity.** Rate limits and pool sizes are starting values. Load targets: 5,000 concurrent agents with SSE, 500 money transactions per minute.
- **Single-session binding (AUTH-4).** Configured via `security_settings.single_session` (`off | web_and_app_each | one_total`, default `off`) on the back-office Security Settings screen; when enabled, newest sign-in wins atomically and revoked sessions receive `401 SESSION_REPLACED`.
- **Compliance decisions** still open: audit log retention and archival, release retention. Decided (3 Dec 2026): database records are never deleted, only their status changes; onboarding device and location rows (`onboarding_request_context`) are marked `retention_expired` after one month by the hourly `onboarding-retention` worker.

## Further reading

| Document                                                                                | For                                                      |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| [Architecture overview](../ARCHITECTURE.md)                                             | Runtime boundaries and frontend delivery                 |
| [Data, scalability and security](ARCHITECTURE_V2.md)                                    | Database tables, Redis keys, scaling and security design |
| [API reference](API.md)                                                                 | Every route and the shared API rules                     |
| [BFF README](../bff/README.md)                                                          | BFF configuration, auth flows, services, observability   |
| [Back-office API README](../admin/api/README.md)                                        | Staff roles, configuration, KYC review API               |
| [Frontend guide](V2_FRONTEND.md)                                                        | Runtime config, remotes, code generation, conventions    |
| [Core contract](CORE_CONTRACT.md)                                                       | Rules for the Java Core team                             |
| [Deployment runbook](../deploy/RUNBOOK.md)                                              | Servers, local deployment, rollback, rotation, backups   |
| [Encrypted environment](../deploy/secrets/README.md)                                    | Every runtime setting and how secrets are managed        |
| [Authentication threat model](THREAT_MODEL_AUTH.md) and [ASVS L2 checklist](ASVS_L2.md) | Security review                                          |
| [UX brief](UX_REVAMP.md) and [fintech UI brief](UX_FINTECH.md)                          | Visual and interaction rules                             |
| [Android SDK README](../mobile/android/onboarding/README.md)                            | Embedding the SDK                                        |
