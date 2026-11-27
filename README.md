# Agent Portal

The v2 agent portal is a React 18 and pnpm monorepo. `apps/shell` hosts federated service remotes, `bff/` serves the agent API, and `admin/` contains the separate back-office web app and API. The Core simulator supports end-to-end work until the Java Core is ready.

New to the project? Start with the [handover guide](docs/HANDOVER.md): setup, every command, local credentials and OTPs, and deployment. To see the screens first, open the [screenshots](docs/SCREENSHOTS.md). Then read the [architecture overview](ARCHITECTURE.md), the [API reference](docs/API.md) and the [documentation index](docs/README.md).

## Local development

Use Node 22, the pnpm version pinned in [package.json](package.json), and a checkout that preserves symlinks.

```sh
pnpm install --frozen-lockfile
pnpm start:v2
```

Open <http://127.0.0.1:4200/dashboard>. The default development configuration uses MSW for mock API responses. Run `pnpm shell:dev` for just the shell. The public runtime configuration, remote URLs and frontend checks are described in the [frontend guide](docs/V2_FRONTEND.md).

For a real BFF, Postgres and Redis, follow the [BFF development setup](bff/README.md). For the local HTTPS deployment and deployed browser tests, use the [runbook](deploy/RUNBOOK.md#local-deployment-macos-no-sudo).

## Repository map

| Path                    | Purpose                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/`                 | Portal shell and federated service apps (dashboard, credit, recharge, BBPS, DMT, AePS, settlement, UPI, PG, insurance, CMS, network) |
| `packages/`             | Shared UI, tokens, configuration, platform, generated API client and history                                                         |
| `bff/`                  | Agent API, worker and Core simulator                                                                                                 |
| `admin/`                | Back-office API and standalone web app                                                                                               |
| `kyc/web`               | KYC review portal for KYC staff (uses the back-office API)                                                                           |
| `mobile/onboarding-sdk` | Android onboarding SDK (Kotlin and Compose AAR) and demo app                                                                         |
| `contracts/`            | BFF, admin and Core OpenAPI contracts                                                                                                |
| `deploy/` and `e2e/`    | Deployment, operator runbook and browser acceptance tests                                                                            |
| `assets/`               | Brand mark used by the v2 sign-in screens                                                                                            |

## Build and verify

- `pnpm frontend:build` builds the v2 shell and remotes. `pnpm frontend:typecheck` checks v2 frontend workspaces.
- `pnpm verify:v2` checks the BFF, frontend and admin. `pnpm verify` adds the Prettier check.
- `pnpm format:check` uses the explicit Prettier globs in the root manifest.
- CI runs on pushes and pull requests: a secret scan of the new commits, deployment script checks, formatting, the v2 gate, the dependency audit and release SBOM, and the frontend smoke test. See the [verification workflow](.github/workflows/verify.yml).
- Commits need `gitleaks` installed (`brew install gitleaks`): the pre-commit hook blocks staged secrets.

## Design tokens

`packages/tokens/{tokens,brand,fintech}.json` hold the current design and brand values. Use the [frontend token guide](docs/V2_FRONTEND.md#tokens); `pnpm gen:tokens` regenerates the v2 token outputs.
