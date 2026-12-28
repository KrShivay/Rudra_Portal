# V2 data, scaling and security

The [architecture overview](../ARCHITECTURE.md) has the topology. Schemas and defaults are in the BFF migrations and configuration. Open decisions are in the project plan.

## Data

- Postgres is durable and owned by the BFF. Lock state and money cooldowns live here.
- No record is ever deleted by retention: a status changes (project rules).
- No full Aadhaar numbers, PID blocks or card data are stored. Mobile and account numbers are masked in logs.
- PAN and date of birth are kept only as HMACs with a versioned pepper. Other sensitive fields are encrypted with a versioned key.
- Plain text kept on purpose (owner, 2 December 2026): the applicant mobile in `onboarding_bindings.scope` and client IPs in `audit_log.ip`.
- The simulator has its own `coresim` database. It keeps money in integer paise with double-entry rows.
- Migrations are reviewed SQL, forward-only, run by a separate migrator user. Destructive changes ship in two releases (add and backfill, then drop).
- Production backups: nightly `pg_dump` plus WAL archiving (pgBackRest) to another machine. Restore drill before go-live and quarterly after.
- Data stays in India (RBI data localisation). Retention periods are an owner decision before production.
- Agent lifecycle: `applied` (Android app) → approved by the KYC portal → the portal signs in `active` agents only.

## Redis

Redis holds only data that can be rebuilt or may expire. Losing it logs people out and empties caches. It never loses money or records.

- Sessions: `sess:…` keys with a TTL, plus a per-agent index for revoking all sessions.
- One-time challenges: `otp:*`, `captcha:*`, `reset:*`. Short TTL, attempt limits, single use.
- Rate limits: `rl:*`. Duplicate in-flight requests: `idem:*`. Caches: `cache:*` with short TTLs.
- BullMQ queues for SMS, email, push, transaction follow-up, KYC decisions, onboarding retention and the outbox.
- Pub/sub `txn:<agent>` sends transaction changes to the BFF instance that holds the agent's event stream.
- Keys carry a `bff:<DEPLOY_ENV>:` prefix. Redis must use `maxmemory-policy noeviction`.
- Add Sentinel (one primary, one replica, three sentinels) when there is more than one app server.

## Scaling and load protection

- BFF instances keep no local state. Start with two per server behind nginx `least_conn`.
- The worker is a separate process. Shutdown drains requests and event streams; deploys roll one instance at a time.
- Rate limits are tiered: strict on auth (per mobile and IP), per agent for money writes, per IP for public endpoints. `429` carries `Retry-After`.
- Backpressure returns `503` with `Retry-After` when event-loop delay or memory crosses a limit.
- Every hop has a timeout. Core calls have a per-service concurrency limit (bulkhead) and circuit breaker.
- Retry only safe or idempotent calls.
- Lists are paginated and report date ranges are capped.
- Add PgBouncer and a read replica when instance count or report load needs them. `audit_log` is partitioned by month.
- nginx caches hashed assets for a year. Manifests and `config.json` are `no-cache`.

### Load targets (P5)

5,000 concurrent agents with event streams; 500 money transactions per minute; p95 under 300 ms for BFF-only endpoints and 800 ms for money creates; under 0.1% unexpected errors over a 30-minute soak with simulator latency. See the [load tests](../load/README.md).

### Deployment stages

Every production stage needs Java Core.

1. One web/app server (nginx, two BFF instances, worker, admin API, Redis) and one database server with backups.
2. Two app servers behind a load balancer, Redis Sentinel, Postgres primary and replica, PgBouncer.
3. More app servers as measured.

## Security

- The frontend holds no secrets. `/config.json` is public. CI fails a build that contains a secret pattern.
- Server secrets are sops/age-encrypted files, decrypted at deploy. Each key has a version and two versions are valid during rotation. See [secrets](../deploy/secrets/README.md) and the [runbook](../deploy/RUNBOOK.md).
- Cookie `__Host-sid`: `Secure; HttpOnly; SameSite=Lax; Path=/`, no `Domain`. CORS allows the exact portal origin only. Writes need `X-Requested-With` and a matching `Origin`.
- The session ID rotates after password, second factor and factor changes. Idle timeout about 15 minutes; absolute 8–12 hours.
- The Android app uses bearer tokens with a bound device key. Onboarding applicants use a separate token on `/sdk/onboarding/v1/*` only ([threat model](THREAT_MODEL_AUTH.md#applicant-bearer-tokens-p8-onboarding), [BFF README](../bff/README.md#onboarding-applicant-api-sdkonboardingv1-p8-a2-and-a5)).
- Staff sign in to the admin module only, with their own cookie. Company SSO is later work. Agent and staff sessions never cross.
- argon2id for passwords, PINs and TPINs. TPIN on every money submit. Device ID is a risk signal, not a lock. Every auth event is audited.
- The public login answer for a locked or disabled account is the same `INVALID_CREDENTIALS`, so it does not reveal that an account exists.
- TLS and HSTS everywhere. Node listens on localhost; Postgres and Redis on the private network only.
- BFF to Core: private network with mTLS.
- Assurance: threat model before auth work, OWASP ASVS level 2 ([checklist](ASVS_L2.md)), gitleaks, dependency audit, ZAP, external penetration test before production.
