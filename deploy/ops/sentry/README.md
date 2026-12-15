# Self-hosted Sentry (opt-in)

Full self-hosted Sentry runs ~20 containers (ClickHouse, Kafka, Snuba, Symbolicator,
Relay, Postgres, Redis, web/workers) and needs ~16 GB RAM. It is kept **out** of
`deploy/ops/compose.yml` so the default local ops stack stays lightweight.

## 1. Install and start

Run the setup script from the repo root. It clones the pinned
`getsentry/self-hosted` release (`26.11.0`) outside the repo at
`~/Documents/ai-work/Rudra/sentry-self-hosted` and runs `./install.sh`
non-interactively:

```sh
bash deploy/ops/sentry/setup.sh
cd ~/Documents/ai-work/Rudra/sentry-self-hosted
docker compose up -d
docker compose run --rm web createuser \
  --email admin@rudra.local \
  --password '<strong-password>' \
  --superuser \
  --no-input
```

Open `http://127.0.0.1:9000` and sign in with that superuser.

## 2. Organization, projects, and DSNs

Create one organization (e.g. `rudra`) and the seven service projects:

| Project             | Surface                          |
| ------------------- | -------------------------------- |
| `rd-bff`            | BFF API (`bff/`)                 |
| `rd-admin-api`      | Back-office API (`admin/api/`)   |
| `rd-core-sim`       | Core simulator (`bff/` sim)      |
| `rd-worker`         | BullMQ / outbox worker           |
| `rd-web`            | Shell + MF remotes (`apps/*`)    |
| `rd-agent-android`  | Agent Android app (`:agent:app`) |
| `rd-onboarding-sdk` | Onboarding SDK (`:onboarding`)   |

In each project: **Settings → Client Keys (DSN)** → copy the DSN into the
corresponding runtime environment as `SENTRY_DSN` (leave empty to disable).

## 3. PII scrubbing (required)

In **Organization Settings → Security & Privacy** (and verify per project):

- **Data Scrubber:** On
- **Use Default Scrubbers:** On
- **Store IP Addresses:** Off (do not store client IPs)
- **Additional Sensitive Fields:** add:
  `authorization`, `cookie`, `token`, `pin`, `tpin`, `otp`, `password`,
  `aadhaar`, `pan`, `pidData`, `mobile`, `mobileNumber`, `agentMobile`,
  `account`, `accountNumber`, `dob`

SDKs (OBS-2..4) also scrub before sending (`beforeSend` / `sendDefaultPii: false`);
server-side scrubbing in Sentry is defence in depth.

## 4. Retention

Set `SENTRY_EVENT_RETENTION_DAYS=30` (or the agreed production window) in
`~/Documents/ai-work/Rudra/sentry-self-hosted/.env` (and `sentry/sentry.conf.py`
if overriding cleanup) before running `install.sh` or `docker compose up -d`.

## 5. Production hosting note

- Host Sentry in an **India region** (data residency for error payloads and
  breadcrumbs).
- Bind Sentry to loopback (`SENTRY_BIND=127.0.0.1:9000`) behind our **nginx**
  reverse proxy with **TLS** terminated at nginx and restricted access
  (VPN / allowlisted operator IPs for the UI; ingest endpoints open to the
  portal/apps).
