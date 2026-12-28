# Agent portal architecture

This describes the v2 code in the workspace. See the [data, scalability and security design](docs/ARCHITECTURE_V2.md) for infrastructure decisions.

## Runtime boundaries

```text
 Agent browser          Android app and SDKs          Staff browser
   | cookie                | bearer token                | cookie
   v                       v                             v
 apps/shell + remotes ->  bff (Fastify)           admin/web, kyc/web -> admin/api
                           |        |  bff worker                        |
                        Postgres   Redis  <------- shared, own roles ----+
                           |
                           v  HTTP contract (mTLS in production)
                 Core simulator (own database)  or  Java Core
```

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

Sales employees use `sales/web` on a separate host. Its generated client calls only `/sales/` through the same host's nginx proxy to the BFF. The BFF sets a host-only session cookie and shares the one-session rule with the field app. The site uses the shared location gate and reads the employee profile and permissions from `/sales/me/v1/`.

The portal team (us) owns the frontend, BFF, back office, KYC portal, Sales site, Android agent app and SDKs; the Java team owns Core later (wallet/ledger of record, transactions, partner and bank integrations), and until then the Core simulator answers the same contract. The project owner owns all decisions, test acceptance and compliance sign-off. The legacy portals already meet NPCI requirements in production; agents, credentials, balances and history start fresh in v2.

## Frontend delivery and conventions

1. The shell reads public runtime settings and remote manifest URLs from `/config.json`, then registers remotes at runtime.
2. Each remote exposes `./routes`. nginx serves release-pinned assets on the remote's own subdomain and allows the portal origin. Visiting a deployed remote directly opens a static page linking back to the portal.
3. Remote routes render inside the shell and use its shared API store. Standalone development uses MSW and its own store.

Apps consume shared packages. Admin and the agent stack have separate app and server entry points. Use the shared Rspack configuration for singleton dependencies. Use the `@rd/ui` token theme and shared components, and pass stable `defaultValues` to React Hook Form's `useForm`. See the [frontend guide](docs/V2_FRONTEND.md) for runtime configuration, code generation and conventions.

## Request and money flow

- The BFF keeps sessions in Redis. It stores records and an append-only audit log in Postgres.
- A money request is saved before Core is called. A timeout leaves it `pending` and the worker finishes it later.
- Updates reach the browser over server-sent events.
- Admins edit, publish and roll back versioned onboarding configs. Each application pins the published version when it is created.
- Cookies are host-only, `Secure` and `HttpOnly` (`SameSite=Lax` for agents, `Strict` for staff). Every browser write needs the exact origin and a CSRF header.
- Personal data is encrypted with versioned AES-256 keys. Identity proofs are stored as peppered hashes.

More: [data, scaling and security](docs/ARCHITECTURE_V2.md) and the [authentication threat model](docs/THREAT_MODEL_AUTH.md).
