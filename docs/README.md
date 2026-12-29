# Documentation

Start with the [handover guide](HANDOVER.md). Open anything else only when the task needs it.

## Set up and run

- [Repository README](../README.md) — the two-minute start.
- [Handover guide](HANDOVER.md) — setup on a new machine, run modes, commands, local accounts and OTPs, testing, troubleshooting.
- [Deployment runbook](../deploy/RUNBOOK.md), [encrypted environment](../deploy/secrets/README.md), [monitoring](../deploy/ops/README.md) — local HTTPS deploy, test server, rollback, alerts.
- [Load tests](../load/README.md) and [security scans](../security/triage.md).

## Architecture and APIs

- [Architecture overview](../ARCHITECTURE.md) — what runs where.
- [Data, scalability and security](ARCHITECTURE_V2.md) — storage, load protection, deployment stages, sessions.
- [API guide](API.md) — shared API rules and how contracts stay in sync. The routes are in `contracts/`.
- [Core contract](CORE_CONTRACT.md), [Core handover pack](core-handover/README.md), [contract runner](../contracts/core-api/README.md) — everything for the Java team.
- [BFF](../bff/README.md) and [back-office API](../admin/api/README.md) — configuration and behaviour per module.
- [Authentication threat model](THREAT_MODEL_AUTH.md) and [ASVS Level 2 checklist](ASVS_L2.md) — read before changing sessions, credentials, recovery or audit.

## Product decisions

- [Parity decisions](PARITY_DECISIONS.md) — what we take from the legacy products, what is dropped or deferred, open questions; web, agent app, onboarding and KYC.
- [Sales requirements](SALES.md) — owner requirements and data design. [Sales behaviour](SALES_BEHAVIOUR.md) — what the server, app and web do today.

## Web

- [V2 frontend](V2_FRONTEND.md) — shell, remotes, shared packages, bundle budgets, browser tests.
- [UI guide](UX_FINTECH.md) — frame, pages, forms, tables, results and UI rules.
- [Theme palettes](THEME_PALETTES.md) — colour sources and brand rules, web and Android.
- [Back-office web](../admin/web/README.md) and [KYC portal](../kyc/web/README.md).
- [Biometric capture](../packages/platform/src/biometric/README.md) — RD devices in the browser.
- [Screenshots](SCREENSHOTS.md) — from 7 December; refreshed in TEST-M.

## Android, onboarding and field SDKs

- [Android workspace](../mobile/android/README.md) — modules, build, run, Play Data safety notes.
- [Agent app design](AGENT_APP.md) — module map, contracts, money pipeline, security.
- [Field SDKs](FIELD_SDKS.md) and [SDK config format](../contracts/sdk-config/README.md) — dynamic forms, camera, location, biometric.
- [KYC portal and onboarding SDK](KYC_ONBOARDING.md) — ownership and owner decisions; [approved step flow](ONBOARDING_FLOW.md); [SDK README](../mobile/android/onboarding/README.md).
- [Onboarding data inventory](ONBOARDING_DATA.md) — device, network and location data, storage, redaction, Play Data safety.

## Keeping docs current

Add a line here when a doc is created and remove it when the doc goes.
