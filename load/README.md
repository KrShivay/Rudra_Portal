# Local deploy load tests

**Sign-in (LOAD-1):** `load/sse-holders.mjs` signs in on the Mac host using the same test-only Redis inbox path as `e2e/support/helpers.ts` (`load/test-inbox.mjs` keeps one reader open for the AUTH-3 image captcha answers; no BFF bypass). Every request carries a fresh `X-Geo` header (`precise,real`), and `terms` is accepted via `/portal/profile/v1/me/profile/terms` when `termsAccepted` is `false` (TNC-1). `load/run.sh` writes the active session cookies to a temporary `0600` file (`k6-sessions.json`, removed on cleanup) so k6 reuses the exact same agent sessions without solving captchas inside Docker and without evicting SSE holder sessions under AUTH-4 single-session mode.

Use Node 22 and the local deploy with PostgreSQL, Redis, the BFF worker, the Core simulator, and nginx running. Run from the repository root with Colima's Docker context selected. The runner uses `grafana/k6:1.0.0` in the VM's host network and opens the SSE connections from Node on the Mac. Stop other suites that reset simulator scenarios or fixtures before starting a run.

The runner keeps the API hostname for TLS and maps it to `192.168.5.2`, the Mac loopback address in Lima's default user-mode network. If your VM uses a different gateway, set `LOAD_K6_DIAL_ADDRESS` to the guest's IPv4 resolution of `host.lima.internal`. The local deploy must be reachable from that address with host loopback enabled. k6 and Node both trust the local deploy CA. `LOCAL_ROOT` defaults to `$HOME/.rudra-local` and `HTTPS_PORT` to `8443`. [Lima user-mode networking](https://lima-vm.io/docs/config/network/user/)

## Local peak and soak settings

Run `pnpm deploy:local:vm` with its default size before peak or soak. Peak,
soak, and ZAP active scans need at least 8 GiB of Colima memory. See the
[local deployment runbook](../deploy/RUNBOOK.md#local-deployment-macos-no-sudo)
for sizing and restart options.

Put these two overrides in the local BFF runtime dotenv at `$LOCAL_ROOT/etc/rudra-bff/bff.env` after deploying. Restart both local BFF instances with `launchctl kickstart -k "gui/$(id -u)/local.v2.bff.3001"` and the same command for port 3002. A subsequent deployment can overwrite the runtime file.

```dotenv
AUTH_IP_LIMIT=12000
RATE_LIMIT_MAX=30000
```

`AUTH_IP_LIMIT` covers captcha issuance and the login-IP failure bucket. `RATE_LIMIT_MAX` uses the existing 60-second window and covers auth, browsing, transactions and SSE opens through nginx. Correct PIN attempts do not spend the per-IP failure budget. The money loop spaces an agent's starts by at least four seconds to stay within the default `MONEY_AGENT_LIMIT=30` per 60 seconds. Keep the default `SESSION_IDLE_SECONDS=900` for these runs. The SSE holders touch their sessions via `/portal/auth/v1/me` every five minutes because the heartbeat only reads expiry. Record the overrides with the results and restore the previous local values after the test.

The generated local nginx config starts with `worker_connections 1024`. Each proxied stream needs one client socket and one upstream socket. For peak and soak, set `worker_rlimit_nofile 16384;` at the top level and `events { worker_connections 16384; }` in the generated `$LOCAL_ROOT/nginx/nginx.conf`. Test the config and reload nginx using its local prefix. Confirm that the OS allows at least 16,384 open files for the nginx worker, at least 8,192 for each BFF launchd process, and at least 8,192 in the shell that starts the Node generator. The nginx deployment regenerates its local config.

## Seed and run

```sh
# For just the smoke profile, seed six agents.
LOAD_SEED_ALLOW=local pnpm load:seed --count 6
pnpm load:smoke

# For peak and soak, populate the full cohort.
LOAD_SEED_ALLOW=local pnpm load:seed
pnpm load:peak
pnpm load:soak

# After all generators stop.
LOAD_SEED_ALLOW=local pnpm load:cleanup
```

Seeding reads the deployed `bff.env`, `migrator.env` and `core-sim.env`. It requires the local BFF migrator role and the migrated simulator runtime role. The seed checks that the BFF and simulator database URLs point to loopback and the `bff` and `coresim` databases. The fixtures use deterministic UUIDs and the reserved mobiles `9999700001` through `9999705000` (outside the `99991xxxxx` onboarding test range). They have working password, PIN and TPIN credentials, all entitlements, funded simulator wallets, a verified DMT sender and beneficiary, and an eligible settlement account. The accounts and settlement eligibility are provisioned up front so onboarding and the payout cooldown are outside the workload. AePS uses the simulator's fictional biometric capture.

You can rerun the seed to complete partial provisioning. Existing fixture balances, transactions and credentials are preserved. Each seed adds a simulator success rule per load agent with a deterministic response delay between 100 and 400 ms for money creates. Run the seed again if another local suite has cleared simulator scenarios. Cleanup covers the full reserved cohort regardless of `--count`, revokes its sessions and removes its BFF and simulator rows. Audit records remain, and short-lived caches and rate counters expire normally.

## Workload

| Profile | SSE ramp and target | Browse VUs        | Money arrivals | Time at target |
| ------- | ------------------- | ----------------- | -------------- | -------------- |
| Smoke   | 5 seconds to 5      | 2                 | 10/min         | 1 minute       |
| Peak    | 3 minutes to 5,000  | 30 seconds to 100 | 500/min        | 15 minutes     |
| Soak    | 3 minutes to 5,000  | 30 seconds to 100 | 500/min        | 30 minutes     |

The runner starts k6 after all SSE streams have delivered their first bytes. Money starts after the browse ramp. `load/sse-holders.mjs` signs in each agent once on the host using password, the AUTH-3 image captcha answer from the local test inbox, PIN, and TNC-1 terms acceptance if needed. `load/run.sh` passes the active session cookies to k6 in a temporary `0600` file (deleted on exit) so each agent keeps a single active session under AUTH-4.

Browsing loops through home, dashboard summary when deployed, wallet, statement, the first report page, and recharge, BBPS and AePS catalogues. Each loop ends with 8–12 seconds of think time. The money scenario schedules an even mix of recharge, BBPS payment after bill fetch, DMT transfer after quote, settlement payout after quote and AePS withdrawal. Every create sends a new idempotency key and the TPIN. At peak this is 100 arrivals/min per service. Money uses up to 128 VUs, with 64 preallocated.

## Results

Each run writes a UTC-timestamped directory under `load/results/`. The runner returns a nonzero exit code if the SSE ramp fails or k6 fails a threshold. Compare the following files.

- `k6-summary.json` contains the threshold results and metrics. Home, reports and the optional summary use `kind:bff` with p95 < 300 ms. Transaction creates use `kind:money` with p95 < 800 ms. Other requests have their own tags. `http_req_failed` must be < 0.1%. The expected password-step 403 and the one-time summary availability probe's 401 or 404 are treated as protocol successes and checked separately by response code. Rate limits and other unexpected 4xx count as failures. Check the per-service success rates, dropped iterations and actual create traffic before using the latency percentiles.
- `sse-summary.json` gives peak and minimum connected counts after readiness, failures, unexpected disconnects, reconnect attempts and successful reconnects. Shutdown closes streams and leaves the final connected count at zero. Look at `minConnectedAfterReady` and the disconnect counters for steady-state coverage. After k6 finishes, `load/sse-check.mjs` fails the run if the holders never reached readiness, `minConnectedAfterReady` fell below 99 % of the target, any SSE response was a 5xx, or any login failed. `SSE_DROP_TOLERANCE` (0–1, default 0.01) changes the allowed drop. A k6 threshold failure keeps its own exit code.
- The optional [ops stack](../deploy/ops/) can show BFF, worker, Redis and Postgres behavior. For the soak, compare memory, pool usage and open connections through the steady window and after shutdown to check for sustained growth. k6 and SSE results alone cannot establish the memory target.

The static checks are `node --check` on the load scripts, `bash -n load/run.sh load/seed.sh`, `node --test load/*.test.mjs`, BFF typecheck and lint, and Prettier over `load/**/*.{js,mjs,ts,json,md}`.
