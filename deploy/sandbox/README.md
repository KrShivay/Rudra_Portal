# Sandbox Kit (Java Core Integration)

Run the full portal stack (BFF, worker, admin API, portal shell + 12 remotes, admin web, KYC web, Sales web, Postgres 16, Redis 7) in Docker Compose (`rd-sandbox`) against either a Java Core sandbox URL or the built-in Core simulator.

The sandbox disables Secure session cookies because Safari rejects them over plain `http://localhost`.

## Prerequisites

- Docker with Compose v2
- `openssl` and `python3` (for `init.sh`)
- Node 22 and `pnpm` (only if running `pnpm core:conformance` from the repo root)

## 1. Initialize environment

```sh
bash deploy/sandbox/init.sh
```

This creates a git-ignored `deploy/sandbox/.env` with random database/Redis passwords, session/identity peppers, data encryption keys, and simulator fixture credentials, and ensures `deploy/sandbox/certs/` exists.

## 2. Start the stack

### Option A: Built-in Core simulator

Leave `CORE_BASE_URL=` empty in `deploy/sandbox/.env` and start with the `simulator` profile:

```sh
docker compose -f deploy/sandbox/docker-compose.yml --profile simulator up -d
```

This starts `core-sim` on `http://localhost:13201` and seeds the fictional agent and back-office fixtures.

### Option B: External Java Core sandbox

Set `CORE_BASE_URL` in `deploy/sandbox/.env` (for example `https://core-sandbox.example.test`). If Core requires mTLS, place the PEM files in `deploy/sandbox/certs/` (mounted read-only at `/etc/rudra/certs`) and set `CORE_TLS_CA_FILE`, `CORE_TLS_CERT_FILE`, and `CORE_TLS_KEY_FILE` in `deploy/sandbox/.env`.

```sh
pnpm sandbox:up
```

Without `--profile simulator`, neither `core-sim` nor the simulator fixture seeders run. Bootstrap the first admin user via `POST http://localhost:13301/admin/auth/v1/bootstrap` using `ADMIN_BOOTSTRAP_TOKEN` from `deploy/sandbox/.env`.

## Service URLs (default ports)

| Service                                | URL                                                                                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portal Shell                           | `http://localhost:13000`                                                                                                                              |
| BFF API                                | `http://localhost:13001`                                                                                                                              |
| Core Simulator (`--profile simulator`) | `http://localhost:13201`                                                                                                                              |
| Admin Web                              | `http://localhost:13300`                                                                                                                              |
| Admin API                              | `http://localhost:13301`                                                                                                                              |
| KYC Web                                | `http://localhost:13302`                                                                                                                              |
| Remotes                                | `http://localhost:13010`–`13021` (`dashboard`, `credit`, `recharge`, `bbps`, `dmt`, `aeps`, `settlement`, `upi`, `pg`, `insurance`, `cms`, `network`) |

Sales web runs at <http://sales.localhost:13303>. Use that hostname to keep the Sales cookie separate from localhost. `SANDBOX_SALES_PORT` sets both the listener and the BFF's allowed Sales origin.

## Fixture logins (simulator profile)

When started with `--profile simulator`, `seed-bff` (`dist/tools/test-agents.js`) and `seed-admin` (`dist/tools/fixtures.js`) provision the fictional accounts:

- **Agents**: `9999000001` (first-login), `9999000002` (ready), `9999000003` (pin-locked), `9999000004` (tpin-cooldown), `9999000005` (disabled), `9999000006` (distributor).
- **Back-office / KYC staff**: `admin@backoffice.example`, `manager@backoffice.example`, `officer@backoffice.example`, `support@backoffice.example`, `kyc_officer@backoffice.example`, `kyc_officer_2@backoffice.example`, `kyc_manager@backoffice.example`.
- **Credentials**: read `TEST_FIXTURE_PASSWORD`, `TEST_FIXTURE_PIN`, `TEST_FIXTURE_TPIN`, and `ADMIN_FIXTURE_PASSWORD` from `deploy/sandbox/.env` (never hard-coded or committed).
- **Sandbox OTPs** (`TEST_AUTH_ENABLED=true`): read the newest unread OTP for a challenge ID from Redis (`test-sms:<challengeId>`).

## Contract conformance

Run the Core contract suite from the repository root against your Java sandbox (or `http://localhost:13201` for the simulator):

```sh
CORE_CONTRACT_BASE_URL=https://your-java-sandbox \
CORE_CONTRACT_AGENT_ID=your-sandbox-agent-uuid \
pnpm core:conformance
```

## Teardown

```sh
pnpm sandbox:down
# Or include -v to remove Postgres and Redis volumes:
docker compose -f deploy/sandbox/docker-compose.yml --profile simulator down -v
```
