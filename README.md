# Agent Portal

The v2 agent portal is a React 18 and pnpm monorepo. `apps/shell` hosts federated service remotes, `bff/` serves the agent API, `admin/` is the back office, `kyc/web` is the KYC portal and `mobile/android` holds the agent app and SDKs. The Core simulator stands in until Java Core is ready.

## Quick start

Use Node 22, the pnpm version pinned in [package.json](package.json), and a checkout that keeps symlinks.

```sh
pnpm install --frozen-lockfile
pnpm start:v2
```

Open <http://127.0.0.1:4200/dashboard>. This uses mock API responses. Commits need `gitleaks` (`brew install gitleaks`); the pre-commit hook blocks staged secrets.

## Where to look

- [Handover guide](docs/HANDOVER.md): setup, run modes, commands, accounts and OTPs.
- [Architecture](ARCHITECTURE.md) and [documentation index](docs/README.md).
- Plan and queue and project rules.
- [BFF](bff/README.md), [API notes](docs/API.md), [frontend guide](docs/V2_FRONTEND.md) and [deployment runbook](deploy/RUNBOOK.md).

The legacy portal was removed from the repository on 26 November 2026. Its last state is the git tag `legacy-final` (`git show legacy-final:legacy/<path>`).
