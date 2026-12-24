# V2 data, scalability and security

Use the [architecture overview](../ARCHITECTURE.md) for the implemented topology. The sections below retain the architecture decisions from the original plan. Table and key sketches describe the design, including proposed infrastructure. Consult the BFF migrations and configuration for deployed schemas and defaults.

The current implementation records PIN and TPIN counts by IST day in Postgres. `cache:me`, multiple application servers, worker metrics and production assurance remain future work. Credit slips use private Postgres storage. P5 capacity inputs and the remaining infrastructure decisions are in the project plan.

The BFF and admin API use `@rd/server-kit` for password hashing and policy, rotating log files, and graceful shutdown.

<!-- prettier-ignore-start -->

## 6. Data

### Postgres (durable, owned by the BFF)

```text
agents(id, mobile, name, role, status, parent_id, created_at, updated_at)
  status: applied → under_review → approved → active → suspended | closed
agent_credentials(agent_id, generation, password_hash, failed_count, locked_until,
                  pin_hash, pin_failed_count, pin_locked,
                  tpin_hash, tpin_failed_count, tpin_locked, tpin_enabled, money_blocked_until,
                  must_change, changed_at)
  generation: incremented on reset or factor change; sessions carrying an older value are rejected
  failed_count/locked_until: password only (5 failures → 1 h); PIN/TPIN locks wait for support unlock
agent_identity_proofs(agent_id, pan_hmac, dob_hmac, pepper_version)   -- written by onboarding/admin, never plain text
entitlements(agent_id, service_code, enabled)
devices(id, agent_id, label, first_seen, last_seen, trusted)
push_tokens(id, agent_id, device_id, token, platform, created_at, last_used)
idempotency_keys(key, agent_id, request_hash, status, response, expires_at)
audit_log(id, actor_id, action, target, ip, request_id, meta, at)   -- append-only, monthly partitions
service_catalogue, settings
outbox(id, topic, payload, status, attempts, next_at)
admin schema (admin module only): backoffice_users(id, email, role, password_hash, ...), banners, notices
coresim database                                      -- simulator only (separate DB): wallets, ledger, transactions, changes, scenarios
```

- Identity lifecycle is shared with the other clients: the Android app creates `applied` agents, the KYC portal (admin module) moves them to `approved`, and the portal signs in `active` agents only.
- No full Aadhaar numbers, PID blocks or card data are stored. Mobile and account numbers are masked in logs. PAN and date of birth are kept only as HMACs (PAN normalised uppercase, DOB as ISO date) with a versioned pepper.
- Other sensitive fields use application-level encryption with a versioned key.
- The simulator's `coresim` tables keep money in integer paise with double-entry ledger rows and an explicit transaction state machine, so the simulator behaves like the real Core. The database and process are removed once Java is live.
- Migrations are reviewed SQL from drizzle-kit, forward-only, run by a separate `migrator` user. Destructive changes ship in two releases (add and backfill, then drop).
- Backups: nightly `pg_dump` plus WAL archiving (pgBackRest) to another machine; restore drill before go-live and quarterly after.
- Data stays in India (RBI data localisation); retention periods are decided by the owner before production (item 4).

### Redis (fast, may be lost)

Redis holds only data that can be rebuilt or safely expire; losing it logs people out and empties caches, never loses money or records. Lock state and money cooldowns are therefore in Postgres; Redis holds only counters below a limit. Details in section 7.

### Object storage

Report exports and uploaded documents go to a private bucket or a private directory served through short-lived signed URLs.

## 7. Scalability and load management

### Redis roles

| Use | Key pattern | Notes |
|---|---|---|
| Sessions | `sess:<pepper version>:<hash(sid)>` with TTL; `agent:<id>:sessions` sorted set | Sliding idle timeout via TTL, absolute timeout in the record, instant revocation of all sessions per agent |
| Challenges | `otp:<id>`, `captcha:<id>`, `reset:<id>` | Short TTL, attempt counters, single use (`GETDEL`) |
| Rate limits | `rl:<scope>:<key>` | Global per-IP limit via the `@fastify/rate-limit` Redis store; auth and factor limits are fixed-window counters (`rl:auth:*`, `rl:factor:*`); IST-day PIN/TPIN counters expire at IST midnight |
| Idempotency locks | `idem:<agent>:<key>` (`SET NX PX`) | Stops duplicate in-flight requests; the durable record stays in Postgres |
| Caches | `cache:catalogue`, `cache:billers:<cat>`, `cache:operators`, `cache:plans:<op>:<circle>`, `cache:me:<agent>` | Short TTLs, explicit invalidation on change, stampede protection with a lock |
| Job queues | BullMQ: `sms`, `push`, `exports`, `txn-status`, `outbox` | Retries with backoff, dead-letter queue, concurrency per queue |
| Events | Pub/sub `txn:<agent>` | Fans transaction state changes out to whichever BFF instance holds the agent's SSE connection |

Configuration: Redis 7 or Valkey, AOF `everysec`, `maxmemory` with `volatile-lru` (only keys with a TTL are evicted), password and TLS or private network only, a separate logical database or prefix per environment. Sentinel (one primary, one replica, three sentinels) when moving to more than one app server.

### Stateless BFF and horizontal scaling

- BFF instances keep no local state; any instance can serve any request. Sessions, limits and locks are in Redis.
- Start with two instances per server (systemd template units `bff@1`, `bff@2`) behind nginx `upstream` with `least_conn`; add instances or servers as load grows.
- Workers run as a separate process so queue spikes do not slow API responses.
- Graceful shutdown: stop accepting, drain in-flight requests and SSE connections, close pools; deploys roll one instance at a time.

### Protecting the system under load

- **Rate limits** in tiers: strict on auth (per mobile number and per IP), per agent for money writes, per IP for public endpoints; responses are `429` with `Retry-After`.
- **Backpressure:** `@fastify/under-pressure` returns `503` with `Retry-After` when event-loop delay or memory crosses a threshold.
- **Timeouts everywhere:** request timeout at nginx and Fastify, a per-call timeout to Core, Postgres `statement_timeout`.
- **Bulkheads:** a separate concurrency limit per service on Core calls, so a slow AePS bank cannot starve recharge.
- **Circuit breakers** per Core service (small in-house module, no dependency): fail fast with a clear "service temporarily unavailable" code while a partner is down.
- **Retries** only for safe or idempotent calls, with backoff, jitter and a retry budget.
- **Request limits:** body size limits per route, pagination required on all lists, maximum date ranges on reports, exports run as jobs.

### Database scaling

- Connection pool per instance sized to the server; PgBouncer (transaction mode) once instance count grows.
- Indexes for every list query; `EXPLAIN` checks in review for new queries.
- A read replica for statements, reports and exports once load requires it.
- `audit_log` partitioned by month; old partitions archived.

### Frontend delivery

- nginx serves static files with Brotli/gzip; hashed assets are cached for a year (`immutable`); `remoteEntry`/manifest files and `config.json` are `no-cache`.
- Each remote deploys to its own folder and subdomain (one wildcard certificate); a CDN can be added in front later without code changes.
- Route-level lazy loading; bundle budgets per app in CI.

### Observability and capacity

- BFF and admin API expose private `/metrics` with request counts and latency by method, route template and status class. BFF adds Core latency and outcomes, bulkhead and breaker, SSE connections, rate limits, money creates, idempotency contention, and Postgres and Redis metrics. The worker serves a separate loopback listener with BullMQ depth and states, job latency and failures, transaction status poll outcomes, and Postgres outbox backlog.
- BFF and worker send OpenTelemetry spans when `OTEL_EXPORTER_OTLP_ENDPOINT` is set. Core receives W3C `traceparent`, and pino records active trace and span IDs. Exported attributes use route templates, bounded operation names, and status codes.
- The [local ops stack](../deploy/ops/README.md) runs Prometheus, Grafana, the OpenTelemetry Collector, and Jaeger. Alerts cover HTTP 5xx and p95 latency, queues and failed attempts, Core circuits, SSE drops, and Postgres and Redis pressure. Backup age and certificate expiry depend on additional scrape series.
- `/healthz` checks process liveness. `/readyz` checks Postgres and Redis reachability.
- The P5 load targets are 5,000 concurrent agents with SSE, 500 money transactions per minute, p95 under 300 ms for BFF-only endpoints and 800 ms for money creates, and under 0.1% unexpected errors over a 30-minute soak with simulator latency.

### Deployment stages

Target server layouts for after the local phase. Capacity stages are independent of environment; every production stage requires Java Core.

| Stage | Layout |
|---|---|
| 1 | Web/app server: nginx (portal and remote static files, API and admin proxies), BFF ×2, worker, admin API, Redis. DB server: Postgres with backups. |
| 2 | Two app servers behind a load balancer, Redis with Sentinel on its own server(s), Postgres primary + replica, PgBouncer. |
| 3 | More app servers as measured. |

## 8. Security

### Secrets and environment

**Frontend: no secrets.** `/config.json` holds only public values (API URL, remote manifest URLs, feature flags, Firebase web config, a referrer-restricted Maps key). A CI check fails the build if a bundle contains a non-allowlisted key or secret pattern. The old `REACT_APP_*` secrets are not carried over; third-party keys from old bundles (Maps, Firebase) are restricted or rotated.

**BFF on plain servers:**

- `bff/.env.example` lists every key with fake values; a zod schema validates config at boot and the process refuses to start on a missing or invalid value.
- On the server: `/etc/rudra-bff/bff.env`, owned by root, mode `600`, loaded by systemd `EnvironmentFile=`. The service runs as an unprivileged user.
- Versioned secrets: one encrypted file per environment in the repo (`deploy/secrets/<env>.env.enc`) using **sops with age keys**; the deploy script decrypts it onto the server. Only holders of the age key can read it.
- Secrets held: session pepper, data-encryption key (versioned), identity-proof (PAN/DOB) pepper (versioned), Postgres `app` and `migrator` credentials, Redis password, SMS gateway credentials, Firebase service account, later the Core client credentials. The admin API has its own session pepper and Postgres role.
- Every key has a version; two versions are valid during rotation. Rotation steps are in `deploy/RUNBOOK.md`.

### Sessions across subdomains

- Cookie `__Host-sid`: `Secure; HttpOnly; SameSite=Lax; Path=/`, no `Domain`, so it belongs to `api.` only. `portal.` and `api.` are same-site, so it is sent with `credentials: "include"`.
- CORS: exact portal origin, `Access-Control-Allow-Credentials: true`, no wildcards. Remote subdomains never call the API.
- CSRF: SameSite=Lax, a required `X-Requested-With: portal` header (forces preflight) and a strict `Origin` check on writes.
- Session ID rotates after password, after 2FA success and on factor changes (not on TPIN verification); idle timeout about 15 minutes, absolute 8–12 hours; optional single active session per agent.
- Android (later) uses opaque bearer tokens on the same session store, with device attestation as a risk signal.
- Onboarding applicants (before an agent exists) use a separate opaque bearer token on `/sdk/onboarding/v1/*` only (mobile OTP, 15 minute sliding, one application), see [THREAT_MODEL_AUTH](THREAT_MODEL_AUTH.md#applicant-bearer-tokens-p8-onboarding) and the [BFF README](../bff/README.md#onboarding-applicant-api-v1onboarding-p8-a2).
- Back-office users sign in to the admin module only, with its own host-only cookie on the admin API subdomain: email and password for now, company SSO (company email) later. Agent sessions never authorize admin routes and admin sessions never authorize `/v1`.

### Authentication controls

argon2id for passwords, PINs and TPINs; the lockout rules in item 28; single-use, short-lived OTP and captcha challenges; TPIN for every money transaction; device ID treated as a risk signal, not a lock; every auth event in the audit log. Error codes include `INVALID_CREDENTIALS`, `CAPTCHA_INVALID`, `ACCOUNT_LOCKED`, `ACCOUNT_DISABLED`, `OTP_INVALID`, `OTP_EXPIRED`, `OTP_LIMIT_REACHED`, `PIN_INVALID`, `PIN_LOCKED`, `TPIN_INVALID`, `TPIN_LOCKED`, `TPIN_REQUIRED`, `TPIN_SETUP_REQUIRED`, `MONEY_COOLDOWN`, `RATE_LIMITED`, `SESSION_EXPIRED`, `TWO_FACTOR_REQUIRED` (`STEP_UP_REQUIRED` is retired in P3a). `ACCOUNT_LOCKED` and `ACCOUNT_DISABLED` are recorded only as audit reasons: the public login response stays `INVALID_CREDENTIALS`, so it does not reveal whether an account exists.

### Transport and browser

- TLS (Let's Encrypt) on all subdomains, HSTS. Node listens on localhost only; Postgres and Redis on the private network only.
- Portal CSP: `script-src 'self'` plus the remote origins, `connect-src` limited to the API origin, remote manifest origins, Firebase endpoints and the RD-service localhost ports, `frame-ancestors 'none'`, no inline scripts.
- `@fastify/helmet` headers on the API; zod validation on every input; the API returns no HTML and the UI renders text only.

### BFF to Core (later)

Private network only, mTLS or short-lived service tokens. Each call carries `agentId`, `requestId`, `traceparent` and `Idempotency-Key`; browser cookies never reach Core.

### Assurance

Threat model before auth work; OWASP ASVS level 2 as the acceptance checklist; gitleaks in pre-commit and CI; `pnpm audit` or osv-scanner plus Renovate; OWASP ZAP baseline against the local deployment; external penetration test before production.

<!-- prettier-ignore-end -->
