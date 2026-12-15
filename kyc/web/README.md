# KYC portal web

A standalone back-office SPA for KYC staff. Run it on Node 22 with `pnpm kyc:web:dev`. The development origin is `http://127.0.0.1:4310`.

For a frontend preview, run `KYC_MOCK=1 pnpm kyc:web:dev`. Use `officer@example.test` or `manager@example.test` with the fixture password `kyc-demo`. The synthetic cases and changes live in memory for the page visit. The report defaults to today's cases, and its case links open the manager reassignment and completed-case views.

For admin-api integration, copy `public/config.example.json` to `public/config.json` and set `adminApiUrl` to the exact API origin. Serve the same runtime configuration in production. K2 must allow the exact KYC web origin and credentialed requests with the `X-Requested-With: admin` header. Use HTTPS to exercise the real session cookies. The app uses `/v1/login`, `/v1/me`, `/v1/password/change`, and `/v1/logout` as in admin web. It clears its visible session on a protected `401` and handles `PASSWORD_CHANGE_REQUIRED` separately.

## Proposed K2 contract

[The typed client](src/api.ts) and [MSW handlers](src/mocks/handlers.ts) describe the working contract for this foundation. Code generation can be added when K2 publishes its OpenAPI schema.

| Method and route                                                  | Request and response                                                                                                                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/kyc/queue`                                               | Officer's assigned cases as `{ cases }`.                                                                                                                                                                  |
| `GET /v1/kyc/cases/:caseId`                                       | Case summary plus sections, documents, available reasons, final decision, and assignment history. Managers can read any case. Officers can read their assigned cases and decision history.                |
| `POST /v1/kyc/cases/:caseId/decision`                             | Expected case `version`, final `outcome`, `remark`, rejection `reasonCode` when applicable, and every reviewed document's ID, file version, outcome and rejection reason. Returns the updated case.       |
| `POST /v1/kyc/cases/:caseId/assignment`                           | Expected case `version`, `officerId`, and `reason`. Returns the updated case.                                                                                                                             |
| `GET /v1/kyc/dashboard`                                           | `{ counts: { approved, rejected, pending }, officers }`. Pending counts all open cases.                                                                                                                   |
| `GET /v1/kyc/officers`                                            | `{ officers }` with active state and assigned, approved and rejected counts.                                                                                                                              |
| `POST /v1/kyc/reports/officer` and `POST /v1/kyc/reports/manager` | Mandatory `from` and `to` dates, optional `status` and `agentMobile` or `agentPan`, one-based `page`, and `pageSize`. Returns `{ rows, total }`. The officer report covers the officer's completed cases. |
| `POST /v1/kyc/reports/manager/csv`                                | Same filters as the report without pagination. Returns `text/csv` with case reference, agent mobile, status, officer, submission and decision dates, and reason code. K2 owns authorization and audit.    |
| `POST /v1/kyc/cases/:caseId/documents/:documentId/grant`          | `{ fileVersion }` → `{ grant, expiresAt }` for the exact reviewed file.                                                                                                                                   |
| `POST /v1/kyc/documents/view`                                     | `{ grant }` → verified bytes with matching PDF, PNG, JPEG, or WebP content type.                                                                                                                          |

- Staff profiles carry the existing admin-api fields. The client accepts `kyc_officer` and `kyc_manager` in `role` or an optional `roles` array, with independent `grants` values `agent_crm`, `merchant_crm`, `agent_profile_edit`, and `document_verification`. K2 enforces permissions at each endpoint.
- Cases use opaque IDs and lowercase statuses. Case and file versions are integers. A stale write returns `409`. Decisions and their document outcomes commit together. An assigned officer may decide only their assigned case. A manager may reassign either open status to an active officer. Completed cases are read-only.
- Reports filter by submission date in Asia/Kolkata, with at most seven inclusive dates and no future dates. Queue, report, CRM, and profile search fields accept either a 10-digit mobile number or a 10-character PAN (normalized uppercase) and send identifier filters in the request body for POST endpoints.
- Document grants travel in request bodies. The viewer checks the content type and shares the admin PDF signature check before creating a temporary object URL.
- CRM, profile editing and standalone document verification have grant-gated routes reserved for their integration.

Run the package checks with `pnpm kyc:web:typecheck`, `pnpm kyc:web:lint`, `pnpm kyc:web:test`, and `pnpm kyc:web:build`. The build checks the same initial and async gzip limits as admin web.
