# Stage 1 deployment runbook

Repository artifacts are ready for review and provisioning. No server, domains,
certificates or identities have been selected. Stage 1 has one web/app server
(nginx, two APIs, worker, Redis) and a separate private Postgres server with
backups. Commands below are operator steps, not actions already performed.
Use Node 22 and the root pinned pnpm; run `pnpm deploy:check` before deployment.

## Release dependency evidence

Run `pnpm sbom:release` from the release checkout to generate production-dependency
CycloneDX inventories in `release/sbom/`. CI uploads this directory as the
`release-sbom` artifact; retain it with the release. The BFF deploy script and the
local deploy copy the inventory into the BFF and admin-api release directories. Frontend
inventories never go into served web roots: the local deploy keeps them in
`$SRV/sbom/<app>/<release>.cdx.json`, and server frontend releases rely on the CI artifact. These lockfile-based
inventories cover v2 packages, not OS packages or deployment images.

Run `pnpm audit:gate` before release. High and critical advisories from deployables and workspace packages reachable through production dependencies fail the gate
unless `security/audit-allowlist.json` contains a matching advisory ID or GHSA,
package, reason and unexpired `YYYY-MM-DD` expiry. Review exceptions and remediate
findings. Tooling-only and legacy-only advisories are listed as not deployed and do not fail the gate; unknown importers fail by default.
An unreachable advisory source exits 2 and also blocks CI; retry when
registry access is available. `pnpm verify:release` runs both checks.

## First bootstrap

Simulator bootstrap is test/local only. Production must never install or start
`core-sim.service`. On the test server create the unprivileged `core-sim` user
and group, install `deploy/systemd/core-sim.service` under `/etc/systemd/system`,
and reload systemd. Create separate `coresim_migrator` and `coresim_app` login
roles and database `coresim` owned by `coresim_migrator`; revoke all database
privileges from PUBLIC, grant CONNECT only to these two roles, revoke CREATE on
public from PUBLIC, and grant USAGE, CREATE on public to the migrator. Set
passwords through your secure database administration process. After simulator
migrations run `deploy/sql/sim-grants.sql` as postgres against `coresim`.
The BFF `app` role must have no CONNECT privilege on `coresim`.

1. Choose an India region/provider, Ubuntu/systemd release, server sizes, private
   network, DB host, SSH access and backup destination. Restrict ingress to SSH
   from operators and HTTP/HTTPS. Do not expose Node, Redis or Postgres publicly.
   Install nginx, certbot, rsync, curl, openssl, age, SOPS, Node 22 at
   `/usr/bin/node`, and pnpm on the deployment workstation. Use trusted distro or
   upstream packages; no application dependency installation runs on the server.
2. Create an unprivileged system user/group `bff` without login/home. Create
   `/srv/rudra/bff` and `/srv/rudra/portal/{shell,dashboard,credit,recharge,bbps,dmt,aeps,settlement,upi,pg,insurance,cms,network,devices,registration}`. Give the SSH deploy
   account write access to these directories; nginx and bff need read/traverse
   access only to releases. Deploy access is privileged: it may execute code as
   bff and use sudo for activation. Restrict it to trusted operators. Ensure
   `/etc/rudra-bff` and `/etc/sops/age` are root:root 700. Provision the age key as
   described in [secrets/README.md](secrets/README.md). Systemd provides private
   temporary space and a writable log directory for each service account.
3. On the DB server install Postgres 16. Bind only on its private interface;
   restrict pg_hba/firewall to the app server and require SCRAM and TLS where the
   network is not encrypted. Use interactive `\password` rather than passwords
   on command lines. As the database administrator, bootstrap:

   ```sql
   CREATE ROLE migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
   CREATE ROLE app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
   CREATE ROLE admin_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
   CREATE DATABASE bff OWNER migrator;
   -- Connect to bff as administrator:
   REVOKE ALL ON DATABASE bff FROM PUBLIC;
   GRANT CONNECT ON DATABASE bff TO app, admin_app, migrator;
   REVOKE CREATE ON SCHEMA public FROM PUBLIC;
   GRANT USAGE, CREATE ON SCHEMA public TO migrator;
   GRANT USAGE ON SCHEMA public TO app, admin_app;
   ```

   Run migrations as migrator (the deploy script does this). After each migration
   that adds tables, apply the reviewed runtime grants as postgres (idempotent):
   `psql -U postgres -d bff -v ON_ERROR_STOP=1 -f deploy/sql/runtime-grants.sql -f deploy/sql/admin-runtime-grants.sql`.
   Use `admin_app` for the back-office API. The portal role has read access to banners and notices.
   Staff credentials are accessible only to the back-office role and database administrators.

   Never grant app ownership, DDL, TRUNCATE, migration-schema privileges or UPDATE/
   DELETE on audit. New tables require reviewed explicit grants. Child partition
   administration stays with migrator; runtime inserts target the parent. Install `audit-partitions.service` and `.timer` alongside the API units;
   after the first deployment, run `systemctl enable --now audit-partitions.timer`.
   The daily UTC timer provisions current + three future months using the retained
   root-only `/etc/rudra-bff/migrator.env`, read by systemd before dropping to bff.
   It never supplies migrator credentials to the API or worker. Monitor timer/service
   failures and `audit_log_default` row counts. The default partition preserves
   writes during missed maintenance; occupied fallback months are left untouched.
   Run `systemctl start audit-partitions.service` to retry maintenance. Configure nightly pg_dump plus WAL/pgBackRest backups to
   another machine in India; test restoration before go-live.

4. On the app server install Redis 7. Match `docker-compose.dev.yml`: bind
   `127.0.0.1`, protected mode, a strong `requirepass`, `appendonly yes`,
   `appendfsync everysec`, `maxmemory 256mb`, `maxmemory-policy noeviction`.
   Keep its config root-restricted (service must be able to read it), persist
   `/var/lib/redis` and enable the service. Size memory after measuring queue
   growth. BullMQ requires `noeviction`: at maxmemory, writes for sessions, rate
   limits and queues fail instead of silently evicting keys. Monitor and alert on
   Redis memory usage; the existing RedisCommandErrors alert reports command failures.
5. Copy `deploy/systemd/bff@.service` and `worker.service` into
   `/etc/systemd/system`; run `systemd-analyze verify` and `systemctl daemon-reload`.
   Enable `bff@3001`, `bff@3002` and `worker` without starting until the first
   deployment has installed code/env. These are the ports in nginx/api.conf;
   change upstream ports and BFF_PORTS together. Units run `node dist/server.js`
   and `node dist/worker.js`. SIGTERM drains for at most SHUTDOWN_TIMEOUT_MS=10000;
   TimeoutStopSec=15s leaves process exit margin. Keep both values aligned.
6. Edit **only** `deploy/nginx/domains.env` for the portal, portal API, admin web, admin API and every remote subdomain, plus certificate paths. Use distinct hostnames for the portal and each remote. These are public inputs. Provision DNS, create
   `/var/lib/letsencrypt/.well-known/acme-challenge`, and obtain a SAN certificate
   covering all configured names using certbot's webroot mode and a temporary HTTP-only nginx
   server. Do not enable the TLS templates before the certificates exist. Enable
   certbot renewal and a successful-renewal hook running `nginx -t` then reload.
   Monitor expiry and test `certbot renew --dry-run`.
7. From repo root, render and install (keep domains.env off secrets paths):

   ```sh
   bash deploy/scripts/render-nginx.sh deploy/nginx/domains.env /tmp/portal-nginx
   # On server: install rendered directory as /etc/nginx/portal,
   # symlink portal.conf, one <remote>.conf per remote (dashboard, credit, recharge, bbps, dmt, aeps, settlement, upi, pg, insurance, cms, network, devices, registration), api.conf, kyc.conf, sales.conf, admin.conf and admin-api.conf into /etc/nginx/conf.d/,
   # remove distro default site, then nginx -t and systemctl reload nginx.
   ```

   gzip is the portable default. If a compatible Brotli module is installed and
   loaded in nginx's main config, render with `BROTLI=1` and run `nginx -t` before
   reload; this enables Brotli with gzip fallback. Never enable unknown directives
   on an nginx build without the module. Shared TLS/HSTS is included in every
   location that sets headers (nginx's header inheritance otherwise drops HSTS).
   HSTS intentionally omits includeSubDomains/preload until domain ownership is
   settled. Paths in nginx/units are the plan's defaults; when changing roots,
   update the templates alongside DEPLOY_ROOT. Domains are sourced in one file.

## Deploy

No SSH command should target a real host until provisioning is approved. Examples
use only environment variables; scripts require an explicit DEPLOY_HOST.

```sh
export DEPLOY_HOST=deploy@server.example.test
export RELEASE=$(date -u +%Y%m%dT%H%M%SZ)
export BFF_SECRETS=deploy/secrets/test.env.enc
export MIGRATOR_SECRETS=deploy/secrets/test-migrator.env.enc
bash deploy/scripts/deploy-bff.sh --dry-run
bash deploy/scripts/deploy-bff.sh
```

Build on Linux with the target server architecture after a frozen-lockfile
install. The client copies the installed production dependency closure into a
self-contained package, preserving dependency-specific versions and relative
links. It neither resolves new versions nor ships the hoisted legacy/frontend
dependencies. No TypeScript runtime is shipped for
migrations: `migrate.mjs` uses the same Drizzle migrator as the BFF script.
The server decrypts with SOPS as root, validates config, migrates as the separate
DB role, installs `/etc/rudra-bff/bff.env` root:root 600, switches `current`, rolls
ports 3001/3002 with direct `/readyz` checks, then restarts the worker. Each gate
allows 30 attempts with a 2s curl timeout and 1s delay. The first bootstrap needs
the table grants above before feature use. Restrict migrator access to deployment and the partition-maintenance unit.
Do not deploy concurrently to the same environment. Release IDs must be unique.
BFF packages are retained for manual rollback; prune old BFF packages manually
only after verifying the rollback window and keeping current and previous code.

After migration 0030, run the slip re-seal from the repository with the BFF
`.env` containing the current data keys and a `DATABASE_URL` with permission to
update `credit_slips` (use the migrator role). Run after each release until it
reports zero failures; it is safe when there are no slips:

```sh
pnpm --filter @rd/bff db:reseal-slips
```

The same command also re-seals `onboarding_documents` (envelope rotation only, so
with `--rotate`; those rows are never plaintext and `onboarding_documents` needs
update permission for the same role). It reports counts per table and exits
nonzero on integrity or decryption failures; only slip IDs and
`<applicationId>/<type>` of onboarding documents are logged. Investigate failed rows before retrying. Rows locked by
other transactions are skipped by the database: rerun after those transactions
finish to ensure the pass is complete. The release migrator does not receive data
keys, so this is a separate operator step.

Create an ignored `deploy/secrets/test.public.json`, shaped like
`apps/shell/config.example.json`, with actual public apiUrl, remote manifest URLs
and boolean flags (mockApi false). Never put secrets here. Current runtime schema
supports apiUrl, remotes and flags only; Firebase web config will be added with
its frontend implementation.

```sh
export FRONTEND_CONFIG=deploy/secrets/test.public.json
export PORTAL_ORIGIN=https://portal.example.test
export KEEP_RELEASES=5
bash deploy/scripts/deploy-frontend.sh --dry-run
bash deploy/scripts/deploy-frontend.sh
```

Both scripts use args for --dry-run and environment variables for host, paths and
release. Frontend defaults to APPS="dashboard credit recharge bbps dmt aeps settlement upi pg insurance cms network devices registration shell". Override APPS to deploy one
existing app independently; its remote URL is pinned to that release. Remotes
not in APPS keep the supplied URL; preserve their pinned release URLs from the
currently deployed config. For a remote-only deploy, publish a new shell config
release as well to direct new sessions to it. Remotes activate before the shell publishes their new URLs. Each app is rsynced to
`/srv/rudra/portal/<app>/<release>/` and activated by atomic `current` rename.
Do not overwrite releases. The config helper pins remote manifests for deployed
apps to `/releases/<app>/<release>/mf-manifest.json` on their own origin.
Set each `remotes.<app>` URL to the HTTPS manifest on its `<APP>_DOMAIN` (from `domains.env`).
`PORTAL_ORIGIN` must be the portal's HTTPS origin with
no path (include the port when nonstandard). It supplies the link on the
static direct-visit pages.
Shell HTML asset URLs also include the release; existing un-hashed filenames
are therefore safe under immutable release URLs. Control files always revalidate.
Remote assets are available on their own origins only. The portal has no
`/remotes/` alias. `/dashboard` and other extensionless shell routes fall back
to shell index.html. On both remote origins, `/` and `/index.html` serve the
static page, which links to the portal without starting the app or making API
requests. Other non-asset URLs serve the same page with HTTP 404. Missing
release assets return 404. Release switches are atomic per app, so keep remote
contracts backward-compatible.

Frontend pruning retains KEEP_RELEASES newest plus current/previous. Choose N
from deploy frequency and maximum supported open-tab age. Tabs older than that
window must reload; preserving every tab indefinitely requires storage policy
and future content-addressed builds. Production release retention is still an owner decision.

## Back-office service

Create an unprivileged `admin-api` system user and group. Install
`deploy/systemd/admin-api.service` and reload systemd. Stage the API package in
`/srv/rudra/admin-api/<release>` using `deploy/scripts/package-bff.mjs <release-dir> admin/api`
after building `@rd/admin-api`. Stage the standalone `@rd/admin-web` build in
`/srv/rudra/admin/web/<release>` and write its public `config.json` with
`{"adminApiUrl":"https://<admin-api-domain>"}`. Give nginx read/traverse access
to the web releases and the service user read/traverse access to the API releases.

Install the separate decrypted environment at `/etc/rudra-admin/admin-api.env`
(root:root 600, parent 700). Use the `admin_app` role and apply
`deploy/sql/admin-runtime-grants.sql` after migrations. Activate each release via
its `current` symlink, restart `admin-api`, and check
`http://127.0.0.1:3301/readyz` and the public HTTPS readiness URL. The admin web
and admin API must be on the same site for the strict, host-only session cookie.
For Sales, include `SALES_DOMAIN` in the certificate and set the BFF's `SALES_ORIGIN` to the exact HTTPS origin. Build with `pnpm sales:web:build`, stage `sales/web/dist` under `/srv/rudra/sales/web/<release>`, and write `config.json` with only `apiUrl` set to that same origin. Point `/srv/rudra/sales/web/current` at the release. The Sales host proxies `/sales/` to the BFF and the general API host blocks that path.

Set `ADMIN_WEB_ORIGIN` to the exact admin web origin. For a separate KYC web
release, set `KYC_WEB_ORIGIN` to its exact HTTPS origin and `KYC_DOMAIN` in the
nginx domain file. Deploy the KYC site on the same site as admin-api and point
`/srv/rudra/kyc/web/current` to its static release. The KYC origin can call the
KYC and shared session routes. Its sign-in requires a KYC role or grant.
Apply `0032_kyc_reviews` and refresh the reviewed runtime grants before
activating the API.

Production activation is an operator step. Keep the previous web and API
releases and the matching admin environment for rollback. The local fixture
tool requires a test deployment and its host marker.

### Core mTLS in production

With `DEPLOY_ENV=production`, set both the BFF's and admin API's `CORE_BASE_URL` to Core's private
HTTPS URL (both require HTTPS and mTLS at startup in production; outside production, an empty admin API URL leaves the KYC routes returning 503).

In each service's SOPS runtime environment that connects to Core, set
`CORE_TLS_CA_FILE` to the PEM CA bundle that verifies Core and set
`CORE_TLS_CERT_FILE` and `CORE_TLS_KEY_FILE` to that service's PEM client
certificate chain and private key. Make the files readable by the service
account (`bff` or `admin-api`) and restrict access to the private key. Restart
the service after rotating the files so it loads the new credentials.

In the BFF runtime environment, set `HOSTED_PROVIDERS` (JSON object keyed by
`aadhaarWallet`, `esign`, and `pg`, each with `allowedOrigins`, optional
`openInBrowser`, and `returnPath`). `allowedOrigins` must be non-empty exact HTTPS origins
in production. `PG_REDIRECT_ORIGINS` and
`ONBOARDING_REDIRECT_ORIGINS` remain supported as deprecated fallbacks for one
release.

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
  --data '{"email":"<admin-email>","name":"<admin-name>","password":"<8–20 characters with a letter and a digit>"}'
```

A 201 response contains the new admin's ID, email and role. Subsequent requests
with the correct token return 404. Remove `ADMIN_BOOTSTRAP_TOKEN` from the
encrypted admin environment, install the updated environment and restart the
API to unregister the route. Leave the token empty in local deployments,
where the staff fixtures create the admin account.

## Rollback

BFF activation automatically restores the previous symlink and env on a failed
restart/readiness gate, then rolls each API and restarts the worker again. It
reports rollback failures and exits nonzero. First-deploy failure stops services
because no previous release exists. Failed SQL is never down-migrated; migrations
must support both old and new code (expand/backfill then later contract).

For the back office, restore the matching `admin-api/current` and
`admin/web/current` symlinks and the previous root-only `admin-api.env`.
Restart `admin-api.service` and gate it on direct and HTTPS `/readyz`. The
database stays at the migrated version.

For manual rollback, on the server stop concurrent deployments, identify the
known-good release and matching root-only env (last deployment preserves
`/etc/rudra-bff/previous.env`). Install that env as bff.env root:root 600, atomically
replace `/srv/rudra/bff/current` using `ln -s <release> .current-next` and
`mv -Tf .current-next current`, then restart bff@3001, gate its direct /readyz,
restart/gate bff@3002, and restart/check worker. Retain older encrypted env
versions in git for older rollbacks; one previous.env is only one rollback step.
For the frontend, repoint each app's current with the same atomic rename to the
known-good retained release. Restore the shell config release as well when remote
versions change. Verify routes and Network manifest/chunk requests afterward.

## Secret rotation

For SOPS identities: add a second recipient, run `sops updatekeys` on both encrypted
files, provision the new private identity securely, and test decryption/deploy
with it. Keep old and new recipients valid during the rollout; then remove the
old recipient, updatekeys again and revoke/delete the old private identity.
Rotate the data encryption key with `sops rotate --in-place` if a recipient was
compromised. SOPS recipient rotation does not rotate application secrets.

For Postgres/Redis credentials: create a second valid credential/role or Redis ACL
user with equivalent minimal permissions, encrypt new URLs, roll APIs and worker,
verify all consumers/backups/migrations, then revoke the previous credential.
Keep old and new credentials valid through rollout and rollback observation.
Do not change a single password in place before rolling consumers.

Application encryption/session rotation (P1.1): `SESSION_PEPPER` is V1;
`SESSION_PEPPER_V2`, `DATA_KEY_V1`, `DATA_KEY_V2` hold at most two versions.
`SESSION_PEPPER_CURRENT_VERSION` and `DATA_KEY_CURRENT_VERSION` select writers.
A blank non-current key disables reads for that version. Never replace a live
version's value in place. First deploy all readers with both keys and V1 writers;
then switch writer selectors to 2 and roll all instances. Keep both peppers for
at least the absolute session lifetime plus rollout/rollback observation (old
sessions retain their original hash). Run `pnpm --filter @rd/bff db:reseal-slips --rotate` with both data keys and
the new current version to rotate slips and onboarding documents; resolve failures and rerun after locks
clear. Re-encrypt other persisted V1 ciphertext before blanking DATA_KEY_V1. Then retire V1 by blanking its keys while selectors
stay at 2. Rollback must retain both keys until the overlap window ends. Further
rotations require a separately reviewed new version slot; never reuse a version
while ciphertext or sessions using it remain. No factor secrets are written yet.
SMS/Firebase/Core credentials need the same overlapping validity once implemented.

## Test-server auth (test server only)

Lets Playwright run every auth path against the real BFF without an SMS vendor.
Never do any of this on production. Design (approved by the owner, 17 November 2026):

- Deployed servers keep `NODE_ENV=production`. `TEST_AUTH_ENABLED` defaults to false. The test sender and fixture tool need `DEPLOY_ENV=test` and `TEST_AUTH_ENABLED=true`; other combinations fail startup.
- A host marker replaces a domain check, because production domains are not chosen yet.
- Use a dedicated test database and Redis, not production data stores.
- Codes are delivered only to registered fictional fixtures. They are never logged or returned by the API, and there is no public OTP or debug route. Captcha, OTP, cooldown, lockout and recovery checks stay on.
- Fixtures are created in one transaction. A mobile owned by an unmarked agent is refused. Reset touches only registered fixtures and their sessions, inbox records and quotas. Never flush Redis globally.
- Each SSH key is restricted to one helper command (`command=...,restrict` plus one sudoers rule).
- Server acceptance is a normal HTTP OTP and recovery run against the production-mode BFF with the test sender on ([auth browser tests](../docs/V2_FRONTEND.md#auth-browser-tests)).

1. Set `DEPLOY_ENV=test` and `TEST_AUTH_ENABLED=true` in the test runtime env.
   Startup and activation also require the host marker:
   `install -o root -g root -m 644 /dev/null /etc/rudra-test-auth`.
   A copied env file therefore cannot enable test auth on another server.
2. Grant the runtime role read access to the fixture registry:
   `GRANT SELECT ON public.test_agents TO app;`. The test sender then delivers
   codes only to registered fixtures, into Redis keys `test-sms:<challengeId>`
   that expire with the OTP. Other numbers get 503 and no code is stored.
3. Install the fixture credentials file (see secrets/README.md), copy
   `deploy/scripts/test-agents.sh` to `/usr/local/sbin/rudra-test-agents`
   (root:root 755) and run `rudra-test-agents` to create the fixtures
   (first-login, ready, pin-locked, tpin-cooldown, disabled; mobiles 9999000001–05). Reruns
   leave them unchanged. `rudra-test-agents --reset` restores only registered
   fixtures: credentials, factor, counters, sessions, inbox and their quotas.
   A fixture mobile owned by an unregistered agent aborts the whole run.
4. Playwright inbox access: create a no-shell user `testinbox`, copy
   `deploy/scripts/test-inbox.sh` to `/usr/local/bin/rudra-test-inbox`
   (root:root 755), add the sudoers rule
   `testinbox ALL=(root) NOPASSWD: /usr/local/bin/rudra-test-inbox` and install
   the CI public key as
   `command="/usr/local/bin/rudra-test-inbox",restrict ssh-ed25519 AAAA… playwright`.
   Playwright reads the challenge ID from the normal API response, then runs
   `ssh testinbox@<test-host> <challengeId>`. Each code can be read once.
5. Playwright fixture reset: create a second no-shell user `testreset` with its
   own key (never reuse the inbox key), copy
   `deploy/scripts/test-fixtures-reset.sh` to
   `/usr/local/bin/rudra-test-fixtures-reset` (root:root 755), add the sudoers rule
   `testreset ALL=(root) NOPASSWD: /usr/local/bin/rudra-test-fixtures-reset` and
   install the key as
   `command="/usr/local/bin/rudra-test-fixtures-reset",restrict ssh-ed25519 AAAA… playwright-reset`.
   The script takes no arguments and only runs the `--reset` above, one run at
   a time. Playwright sets `E2E_RESET_SSH=testreset@<test-host>` and
   `E2E_INBOX_SSH=testinbox@<test-host>`.

For test deployments export `DEPLOY_ENV=test`, `SIM_SECRETS` and
`SIM_MIGRATOR_SECRETS` pointing to separate SOPS dotenv files. The runtime file
must contain only SIM_* assignments, including `SIM_DATABASE_URL` for
`coresim_app`, `SIM_HOST=127.0.0.1` and `SIM_PORT=3201`. The migrator file
contains `SIM_DATABASE_URL` for `coresim_migrator`. Set BFF `CORE_BASE_URL` to
`http://127.0.0.1:3201`. The deploy migrates and grants before switching release,
then restarts and checks core-sim before BFF. Use `DEPLOY_ENV=production` for
production; no simulator secrets or service are deployed or started there.
Simulator migrations are forward-only. For manual test rollback restore the
matching `/etc/rudra-bff/previous-core-sim.env` with the prior release and
restart/check `core-sim` before restarting BFF; check
`curl --fail http://127.0.0.1:3201/readyz`. A release predating the simulator
cannot serve the new Core API; retain a simulator-capable rollback release.

## Local deployment (macOS, no sudo)

This is a test-only adaptation of the server steps above. Setup, commands, URLs,
accounts and OTPs are in the [handover guide](../docs/HANDOVER.md#mode-3-local-https-deployment).
This section covers what differs from a server. Run from the repository root.
`LOCAL_ROOT` defaults to `$HOME/.rudra-local`; generated identities and encrypted
fictional secrets live under its `secrets` directory. Never print decrypted envs.

`pnpm deploy:local:vm` starts Colima with 2 CPUs and 8 GiB by default. Set
`COLIMA_PROFILE`, `COLIMA_CPUS`, `COLIMA_MEMORY_GIB` or `COLIMA_DISK_GIB` (disk can
only grow). To resize a running VM use `pnpm deploy:local:vm --yes` (or
`COLIMA_RESIZE=1`); containers stop for about a minute and volumes stay. Peak, soak
and ZAP active scans need at least 8 GiB.

| Server step      | Local equivalent                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| First bootstrap  | `pnpm deploy:local:up` (`deploy/local/up.sh`); provisions local services and prerequisites.                                                                                                                  |
| Deploy           | `pnpm deploy:local:deploy` (`deploy/local/deploy.sh`); builds and activates local releases.                                                                                                                  |
| Rollback         | `pnpm deploy:local:rollback` (`deploy/local/rollback.sh`); restores retained releases.                                                                                                                       |
| Secret rotation  | Apply the overlap procedure above to the encrypted files under `$LOCAL_ROOT/secrets`, then redeploy and verify before retiring old values.                                                                   |
| Test-server auth | `bash deploy/local/fixtures.sh` creates fixtures; `bash deploy/local/fixtures.sh --reset` resets only those fixtures. Run `pnpm test:v2:local` and `pnpm test:admin:local` against the dedicated deployment. |

Rerun `pnpm deploy:local:up` on existing installations to add the isolated
coresim database, roles and encrypted simulator credentials. Local activation
migrates it, loads its launchd agent before BFF, and checks port 3201. The
first simulator-capable release has no simulator-capable previous release;
deploy a second release before testing rollback.

Rerun `pnpm deploy:local:up` to add the admin credentials and TLS names.
When the leaf lacks a configured name, bootstrap keeps a timestamped copy and
reissues it from the same CA. The existing age identity and bootstrap secrets
are reused. The admin API starts after the BFF instances and is gated on port 3301. Activation and rollback switch the API and web releases with the matching
`$LOCAL_ROOT/etc/rudra-admin/admin-api.env`. Rolling back to a pre-admin release
stops the admin API and removes both admin nginx sites from the active config.

The local scripts use launchd user agents instead of systemd, a mkdir lock instead of flock, Homebrew paths under `LOCAL_ROOT` instead of `/etc` and `/srv`, and no SSH or sudo.
Nginx binds only `127.0.0.1:8080` and `127.0.0.1:8443`. Every app and API uses a
`*.v2.localhost` name (`https://<name>.v2.localhost:8443`) without `/etc/hosts` entries.
Re-run `pnpm deploy:local:up` when upgrading to add new hostnames to the local TLS
certificate and environment. Sales web uses `sales.v2.localhost` and `$SRV/sales/web/current`. KYC web is served once staged at `$SRV/kyc/web/current`.
A local CA replaces Let's Encrypt; trust it in
the login keychain only if desired. Docker hosts Postgres at 127.0.0.1:55432
and Redis at 127.0.0.1:56379; existing 5432/6379 services are untouched.
Local Redis uses `maxmemory 256mb` and `maxmemory-policy noeviction`, required by
BullMQ. At the limit, session, rate-limit and queue writes fail instead of silently
evicting keys; monitor and alert on Redis memory usage. Re-run `pnpm deploy:local:up`
to update the configuration and apply the policy and disable RDB snapshots on an
existing Redis container. Local persistence uses AOF only (`appendfsync everysec`);
production persistence will be decided with hosting.
The test-auth marker is `$LOCAL_ROOT/etc/rudra-test-auth`. Browser tests decrypt the
local runtime and fixture envs in memory, read a single-use OTP from the local
Redis inbox, and reset via the local fixture script; no SSH accounts are used.
They ignore TLS errors for the local CA. `E2E_BASE_URL` and `E2E_API_URL` can
override the default portal and API URLs. The admin browser tests read
`ADMIN_ORIGIN` and `ADMIN_API_ORIGIN` when specified and reset the fictional back-office staff
fixtures along with the agent fixtures.

Remote public release assets allow CORS from the portal origin without
credentials. The renderer adds the remote origins to the portal CSP in both
`script-src` (remote scripts) and `connect-src` (manifest fetch). Retained
release URLs protect existing tabs; production retention is still an owner decision.
Run `pnpm test:deploy:local` against the deployed stack to verify direct visits,
404 status, the retired portal manifest route, and a portal sign-in that loads
the dashboard. The suite writes light and dark desktop and mobile screenshots of the dashboard direct-visit page
to `e2e/visual/__screens__/`. Override remote origins with `E2E_DASHBOARD_URL`
and `E2E_CREDIT_URL`.
Verify the remaining chunk and cookie behavior in a real browser, then
deploy a second release and exercise rollback. Local test auth is never for production.

## Backup and restore drill (local)

With the local containers running and fixtures installed, run `pnpm backup:local`
or `pnpm drill:local`. Backups are stored outside the checkout under
`$LOCAL_ROOT/backups` (default `~/.rudra-local/backups`), with directory mode
0700 and files mode 0600. The last seven are kept; set `BACKUP_KEEP` to a
positive integer to change that. Schedule backups separately; no scheduler is
installed by these commands. Each database has its own consistent snapshot;
the Redis RDB is captured separately, so these are not a single cross-service
point in time. The drill checks snapshot row counts, migration tables and a
fixture agent, then drops its scratch databases. It records timings and size in
`drill-log.md`. It does not test decrypting sealed data or restoring Redis.

RPO and RTO have not been observed yet: run the drill on the target local setup
and record its output. Backup frequency bounds the nominal RPO, subject to the
separate snapshot times; the recorded restore time covers database restore only,
not Redis, service restart or end-to-end recovery.

For a live restore, stop traffic and concurrent deployments, then run
`bash deploy/local/restore.sh <backup-directory> --target live --yes-i-mean-it`.
This replaces both databases and the Redis data, stops the local API, worker and
simulator launchd agents, and leaves them stopped. Verify Redis and restart the
deployment with `pnpm deploy:local:deploy`, then check readiness and fixtures.
Failure can leave a partially restored stack; investigate before restarting.
Scratch restore is the default and refuses existing `_drill` databases.

Successful backups atomically update `$LOCAL_ROOT/backups/backup.prom` in
Prometheus textfile format. The current ops compose does not scrape it. To use
the existing `BackupTooOld` alert, add a node_exporter service to
`deploy/ops/compose.yml`, mount that backups directory read-only at `/textfile`,
start it with `--collector.textfile.directory=/textfile`, and add its `/metrics`
target to `deploy/ops/prometheus.yml`. Confirm the target and series in
Prometheus. Until then the alert has no series and cannot fire; it also does not
alert on a missing series. Monitor backup execution separately.

These local copies are neither off-site nor encrypted at rest. Choose encrypted
storage, off-site copies, retention and a recovery schedule in the hosting
decision, and separately test the full recovery procedure.

## Operations and acceptance

- `curl --fail https://<api-domain>/healthz` checks process health; `/readyz` checks
  Postgres and Redis. Also check each localhost port directly. Keep /readyz
  reachable through nginx. BFF owns exact-origin credentialed CORS;
  nginx adds no CORS. Browser sessions use API-only
  `__Host-sid`, Secure/HttpOnly/SameSite=Lax/Path=/ and no Domain.
- The public API denies `/metrics`. For Prometheus on the ops server, set
  `METRICS_LISTEN=10.0.0.5:9180` to this host's private address and set
  `METRICS_ALLOW` to comma-separated Prometheus IPs or CIDRs in `domains.env`.
  Render into a clean directory, install and symlink the resulting `metrics.conf`
  into `/etc/nginx/conf.d/`, then run `nginx -t` before reloading. Scrape
  `http://10.0.0.5:9180/bff/3001/metrics` and `/bff/3002/metrics` separately;
  routes follow the loopback BFF upstream ports in `api.conf`. Restrict network
  access with firewall rules too: the listener uses IP allow-listing only, with
  no TLS or basic authentication. Empty `METRICS_LISTEN` disables rendering;
  remove any installed `metrics.conf` symlink when disabling it. The worker serves its own metrics on loopback port 9401 (`WORKER_METRICS_PORT`); this proxy does not forward them, so scrape them on the host.
- `systemctl status bff@3001 bff@3002 worker`. Inspect the worker's readiness
  log and Redis queue when accepting deploys. Startup and log-write diagnostics
  go to the journal (`journalctl -u bff@3001 -u worker`) or the local
  `local.v2.*.err.log` files.
- Use the distro nginx logrotate policy (daily, compressed, bounded retention,
  reopen signal). Configure rotation for Redis, Postgres and the journal.
  Alert on readiness, queue backlog, cert expiry, backup failures, latency and
  disk. Test restore before production.
- On the actual server confirm shell /dashboard loads its pinned manifest and
  remoteEntry/chunks from config.json, CSS renders under CSP, missing assets are
  404, controls have no-cache, release assets immutable, security headers exist
  on success and errors, and HTTPS API /readyz succeeds. CI must be green after
  pushing (this task makes no commit or push).

### Server application logs

On systemd, read the BFF instances and worker in `/var/log/rudra/bff/`
(`bff-3001.log`, `bff-3002.log`, `worker.log`), the admin API in
`/var/log/rudra/admin-api/admin-api.log`, and the test simulator in
`/var/log/rudra/core-sim/core-sim.log`. Locally, all four service types use
the same filenames in `~/.rudra-local/logs/`.

Use `tail -F /var/log/rudra/bff/bff-3001.log` to follow JSON records across
rotation. The application rotates files before they exceed 50 MiB by default,
keeping five archives with `.1` as the newest. Oversized records stay whole.
Tune `LOG_FILE_MAX_BYTES` and `LOG_FILE_KEEP` in the service environment.
Each file has one writer and application logs are kept on the host.
During a disk error the service continues, skips failed records, and retries on
subsequent records.

- RD allowlist currently includes loopback ports 11100–11120 (the reference discovery range) over HTTP/HTTPS only;
  select exact vendor ports and test browser mixed-content/local-network policy
  before accepting AePS or DMT with real RD devices. A CSP allowlist does not bypass browser restrictions. Firebase
  hosts are explicit; confirm SDK endpoints when push is implemented. Inline
  styles are allowed for MUI/Emotion; inline scripts remain forbidden.
