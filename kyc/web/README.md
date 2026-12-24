# KYC portal web

A standalone back-office SPA for KYC staff. Run it on Node 22 with `pnpm kyc:web:dev`. The development origin is `http://127.0.0.1:4310`.

For a frontend preview, run `KYC_MOCK=1 pnpm kyc:web:dev`. Use `officer@example.test` or `manager@example.test` with the fixture password `kyc-demo`. The synthetic cases and changes live in memory for the page visit. The report defaults to today's cases, and its case links open the manager reassignment and completed-case views.

For admin-api integration, copy `public/config.example.json` to `public/config.json` and set `adminApiUrl` to the exact API origin. Serve the same runtime configuration in production. K2 must allow the exact KYC web origin and credentialed requests with the `X-Requested-With: admin` header. Use HTTPS to exercise the real session cookies. The app uses `/admin/auth/v1/login`, `/admin/auth/v1/me`, `/admin/auth/v1/password/change`, and `/admin/auth/v1/logout` as in admin web. It clears its visible session on a protected `401` and handles `PASSWORD_CHANGE_REQUIRED` separately.

## Staff API

The staff API is the [admin-api contract](../../contracts/admin-api/openapi.json): KYC routes are under `/kyc/cases/v1`, and login, logout, `me` and password change are the shared `/admin/auth/v1` routes. `pnpm kyc:web:codegen:check` keeps [the generated client](src/api/generated-api.ts) in step; [MSW handlers](src/mocks/handlers.ts) serve the same paths in development.

- Staff profiles carry the existing admin-api fields. The client accepts `kyc_officer` and `kyc_manager` in `role` or an optional `roles` array, with independent `grants` values `agent_crm`, `merchant_crm`, `agent_profile_edit`, and `document_verification`. K2 enforces permissions at each endpoint.
- Cases use opaque IDs and lowercase statuses. Case and file versions are integers. A stale write returns `409`. Decisions and their document outcomes commit together. An assigned officer may decide only their assigned case. A manager may reassign either open status to an active officer. Completed cases are read-only.
- Reports filter by submission date in Asia/Kolkata, with at most seven inclusive dates and no future dates. Queue, report, CRM, and profile search fields accept either a 10-digit mobile number or a 10-character PAN (normalized uppercase) and send identifier filters in the request body for POST endpoints.
- Document grants travel in request bodies. The viewer checks the content type and shares the admin PDF signature check before creating a temporary object URL.
- CRM, profile editing and standalone document verification have grant-gated routes reserved for their integration.

Run the package checks with `pnpm kyc:web:typecheck`, `pnpm kyc:web:lint`, `pnpm kyc:web:test`, and `pnpm kyc:web:build`. The build checks the same initial and async gzip limits as admin web.
