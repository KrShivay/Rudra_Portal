# Agent portal architecture

This describes the v2 code in the workspace. See the [data, scalability and security design](docs/ARCHITECTURE_V2.md) for infrastructure decisions.

## Runtime boundaries

| Component                              | Responsibility                                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/shell`                           | Hosts the portal document and owns sign-in, session, routing, navigation, theme and remote registration.                                                                 |
| `apps/{dashboard,credit,recharge,...}` | Federated feature apps with their own builds and routes. The full list is in the [handover guide](docs/HANDOVER.md#repository-map).                                      |
| `packages/`                            | Shared UI, design and brand tokens, platform behavior, Rspack and test presets, API client and history components.                                                       |
| `bff/`                                 | Fastify agent API, with Postgres for durable records and Redis for sessions, cache, rate limits, queues and events. The worker runs separately.                          |
| Core simulator                         | Separate process and database. The BFF uses the same HTTP contract for the simulator today and Java Core later. Java owns the ledger of record and partner integrations. |
| `admin/web` and `admin/api`            | Standalone back-office SPA and Fastify API with their own origins, session and database role. They share the Postgres server with the BFF.                               |

The agent browser sends credentialed HTTPS requests to the BFF. Admin traffic goes through the admin API. See the [BFF reference](bff/README.md), [admin API guide](admin/api/README.md), [Core contract](docs/CORE_CONTRACT.md) and [deployment runbook](deploy/RUNBOOK.md).

## Ownership

The portal team (us) owns the frontend, BFF, back office, KYC portal, Android agent app and SDKs; the Java team owns Core later (wallet/ledger of record, transactions, partner and bank integrations), and until then the Core simulator answers the same contract. The project owner owns all decisions, test acceptance and compliance sign-off. The legacy portals already meet NPCI requirements in production; agents, credentials, balances and history start fresh in v2.

## Frontend delivery and conventions

1. The shell reads public runtime settings and remote manifest URLs from `/config.json`, then registers remotes at runtime.
2. Each remote exposes `./routes`. nginx serves release-pinned assets on the remote's own subdomain and allows the portal origin. Visiting a deployed remote directly opens a static page linking back to the portal.
3. Remote routes render inside the shell and use its shared API store. Standalone development uses MSW and its own store.

Apps consume shared packages. Admin and the agent stack have separate app and server entry points. Use the shared Rspack configuration for singleton dependencies. Use the `@rd/ui` token theme and shared components, and pass stable `defaultValues` to React Hook Form's `useForm`. See the [frontend guide](docs/V2_FRONTEND.md) for runtime configuration, code generation and conventions.
