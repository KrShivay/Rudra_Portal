# Local observability

Run these commands from the repository root with the local deploy and Colima running.

```sh
docker compose -f deploy/ops/compose.yml up -d
docker compose -f deploy/ops/compose.yml ps
docker compose -f deploy/ops/compose.yml down
```

Named volumes retain Prometheus metrics for 15 days, Grafana state, Jaeger
traces for 48 hours, and Loki logs for 7 days (`168h`) across restarts.

| Service                      | URL                           |
| ---------------------------- | ----------------------------- |
| Prometheus targets           | http://127.0.0.1:9090/targets |
| Prometheus alerts            | http://127.0.0.1:9090/alerts  |
| Grafana                      | http://127.0.0.1:3000         |
| Jaeger                       | http://127.0.0.1:16686        |
| Loki                         | http://127.0.0.1:3100         |
| Collector OTLP/HTTP base URL | http://127.0.0.1:4318         |

Grafana starts with its default local login (`admin` / `admin`). The Rudra
folder has **API overview**, **Money and Core**, **Worker, queues and SSE**,
and **Logs** dashboards. Grafana Explore has Prometheus, Jaeger, and Loki
datasources linked together.

## Scrapes

Prometheus scrapes `/metrics` on the BFF instances (3001, 3002), worker
(9401), and admin API (3301) directly. The applications bind to the Mac's
loopback interface, and the public nginx API vhosts deny `/metrics`.

Compose maps `host.docker.internal` to the Colima/Lima host loopback address,
`192.168.5.2` on the default user-mode network. If your Colima profile uses a
different address for `host.lima.internal`, look up that address in
`colima ssh -- getent hosts host.lima.internal` and set `OPS_HOST_IP` when
starting Compose. This requires Lima host-loopback access. See the
[Lima user networking docs](https://lima-vm.io/docs/config/network/user/).
Check the four targets in Prometheus after startup. Update the scrape target
if you override `WORKER_METRICS_PORT` in the worker environment.

Pool total and idle are application sessions in `pg_stat_activity`. Waiting
estimates pressure as the number of simultaneous application operations above
the configured pool size. Postgres.js can pipeline requests and exposes no
waiter count. Both the worker and BFF sample through a single separate,
short-lived connection per process. The worker counts pending rows in the
Postgres outbox; the queue depth metric counts BullMQ jobs outside completed
and failed states.

## Traces

Opt in on local deploy by passing the collector base URL at release activation.

```sh
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 pnpm deploy:local:deploy
```

Activation records the endpoint in the local runtime's `otel.env`, which both
launchd services read on startup. A deploy keeps the previous endpoint when
the variable is omitted. Pass an empty value on deploy to disable tracing.
For a standalone BFF or worker, set the same env var on its process. With the endpoint
set, send an API request that calls Core and select `rd-bff` in Jaeger. The
server span and Core client span should share a trace ID with the correlated
pino entry. Select `rd-worker` for transaction status processing and worker
Core calls. Admin API exposes request metrics and would need its own
OpenTelemetry dependencies and setup for tracing.

## Logs (Loki + Alloy)

Grafana Alloy (`deploy/ops/alloy.alloy`) tails `${OPS_LOG_DIR:-$HOME/.rudra-local/logs}/*.log`
read-only and ships pino JSON logs to Loki (`deploy/ops/loki.yml`, single-binary
filesystem storage, 7-day retention). Before shipping, Alloy scrubs fields
matching `authorization|cookie|token|pin|tpin|otp|password|aadhaar|pan|pidData`
as defence in depth. Only low-cardinality fields (`service`, `level`, `env`)
are indexed as labels; `reqId`, `requestId`, `traceId`, `trace_id`, `code`,
`reason`, `agentId`, and `route` are stored as structured metadata.

To override the tailed log directory (e.g. for testing):

```sh
OPS_LOG_DIR="$HOME/Documents/ai-work/Rudra/tmp/ops-logs" docker compose -f deploy/ops/compose.yml up -d loki alloy grafana
```

To search every log line for one request ID:

1. Open Grafana (`http://127.0.0.1:3000`) → **Dashboards → Rudra → Logs**.
2. Paste the request ID into the **Request ID** variable at the top (or filter
   by **Service**).
3. Click **View Trace in Jaeger** on any log line with a `traceId`/`trace_id` to
   jump to Jaeger, or use **Logs for this span** in Jaeger to jump back to Loki.

## Error tracking (Sentry, opt-in)

Full self-hosted Sentry requires ~16 GB RAM and is not part of the default
`compose.yml`. See [deploy/ops/sentry/README.md](sentry/README.md) and
`deploy/ops/sentry/setup.sh` to install the pinned `getsentry/self-hosted`
release outside the repo.

Planned SDK runtime variables (OBS-2..4, documented in `deploy/secrets/README.md`):

- `SENTRY_DSN` — optional Sentry DSN per service; empty disables reporting.
- `SENTRY_ENVIRONMENT` — environment tag (`local`, `test`, `production`).
- `SENTRY_TRACES_SAMPLE_RATE` — trace sample rate (`0`..`1`).

## Alert checks

```sh
docker run --rm -v "$PWD/deploy/ops:/ops:ro" -w /ops \
  --entrypoint /bin/promtool prom/prometheus:v3.5.5 test rules alerts.test.yml
```

Prometheus evaluates the rules and shows pending and firing alerts in its UI.
Redis memory is sampled at each BFF scrape; a zero maxmemory means unlimited and
does not trigger a ratio alert. The BFF RSS alert assumes the default 1 GiB
`MAX_RSS_BYTES`; adjust its threshold if the deployment overrides that setting.
Backup age uses the `rd_backup_last_success_timestamp_seconds` metric from L4.
Certificate expiry uses `probe_ssl_earliest_cert_expiry`; add a blackbox exporter
with the correct CA and target to supply it. Both rules need their respective
scrape series before they can fire.

The API overview dashboard shows security event rates by scrape job and category.
The BFF API, worker, and admin API expose counters with fixed `category` and
`outcome` labels. Lockouts, integrity failures, privileged changes and credential
resets also emit a structured warn line with `security`, `category` and `action`.
Counts reflect successful audit inserts, or failed inserts for `audit_write_failed`.
For transactional staff operations, an insert is observed before the enclosing
transaction commits. Lockout events can include repeat denials against a locked
account or factor. Central log forwarding and the monitored sink are hosting
decisions under item 15 of the project plan.

| Alert                 | Severity | Fires when                                                                     |
| --------------------- | -------- | ------------------------------------------------------------------------------ |
| AgentAuthFailureSpike | Warning  | BFF authentication denials exceed 1 per second over 5 minutes                  |
| LockoutSpike          | Warning  | A scrape job reports more than 10 lockout events in 15 minutes                 |
| StaffAuthFailures     | Warning  | Admin authentication denials exceed 10 in 15 minutes                           |
| PrivilegedChangeBurst | Warning  | Admin privileged changes and credential resets total more than 5 in 10 minutes |
| IntegrityFailure      | Critical | Any monitored service records an integrity failure in 5 minutes                |
| AuditWriteFailed      | Critical | Any monitored service records an audit insert failure in 5 minutes             |
