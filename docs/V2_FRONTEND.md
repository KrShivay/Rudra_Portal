# V2 frontend development

Use Node 22 and the pinned pnpm version in the root package.json.

```sh
pnpm install --frozen-lockfile
pnpm start:v2
```

Open http://127.0.0.1:4200/dashboard. The shell fetches `/config.json`, registers
the configured dashboard and service remotes, and redirects anonymous users to sign in.
The standalone dashboard is at http://127.0.0.1:4201/dashboard. Development uses
MSW for local UI work without BFF, Postgres or Redis processes.

| Remote       | Dev port | Local deployment host     |
| ------------ | -------: | ------------------------- |
| dashboard    |     4201 | dashboard.v2.localhost    |
| credit       |     4202 | credit.v2.localhost       |
| recharge     |     4203 | recharge.v2.localhost     |
| bbps         |     4204 | bbps.v2.localhost         |
| dmt          |     4205 | dmt.v2.localhost          |
| aeps         |     4206 | aeps.v2.localhost         |
| settlement   |     4207 | settlement.v2.localhost   |
| upi          |     4208 | upi.v2.localhost          |
| pg           |     4209 | pg.v2.localhost           |
| insurance    |     4210 | insurance.v2.localhost    |
| cms          |     4211 | cms.v2.localhost          |
| network      |     4212 | network.v2.localhost      |
| devices      |     4213 | devices.v2.localhost      |
| registration |     4214 | registration.v2.localhost |

Runtime configuration is public data. Never put credentials in it.

Text, number, date and password fields in new-entry forms and credential flows start empty. Edit forms show saved values, and report and statement filters show the selected range. Forms and inputs disable browser autofill with `autocomplete="off"`, including SMS OTP fields. Password, PIN and TPIN fields use `new-password` to discourage saved-credential fill. Sign-in credentials are editable immediately and use field names generated when the form mounts. Radio and select controls can keep their default choices, and Back within a stepper preserves entries for the current transaction.

## Bundle budgets

Production builds enforce Rspack limits of 250,000 bytes per entrypoint and
525,000 bytes per asset. They also run the gzip check below. Run `pnpm frontend:budget`
to check the shell and all remotes again using existing build output.
The initial group measures scripts in `index.html` for the shell and admin web.
Remote static pages are script-free, so their initial group measures the emitted
`main.js` and `remoteEntry.js` directly.

For remotes, the shared fallback group measures the remaining scripts listed in
`mf-manifest.json` under shared assets, unless the manifest also lists them under
an exposed module. The async group measures the rest, including all exposed
chunks. Each file is counted once and gzipped independently, as served over HTTP.
Each remote has separate async and shared fallback limits with roughly 15%
headroom above its baseline. For the shell and admin web, the async group
measures all JavaScript outside the initial group. Run
`pnpm frontend:budget -- --shared` to list raw and gzip sizes for each shared
manifest entry and its chunks.

| Key           | Meaning                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| apiUrl        | Absolute HTTP(S) BFF base URL, with an optional base path.                                                                                          |
| remotes       | Map of runtime remote names to absolute HTTP(S) mf-manifest.json URLs. Names use lowercase letters, digits and underscores, starting with a letter. |
| flags         | Map of public boolean feature flags.                                                                                                                |
| flags.mockApi | In development only, start MSW with development API fixtures. Defaults to off when absent.                                                          |

apps/shell/config.example.json is the production-shaped example. For development,
edit apps/shell/public/config.json. Production serves config.json as a separate
file beside index.html; promote the same JavaScript bundles between environments.
The shell fetches config with cache: no-store. Remote manifests and config should
also be served with revalidation rather than immutable caching.

The shell and each remote import only shared packages. The lint preset rejects
cross-app imports. packages/config owns the entire federation shared scope;
app configs specify only their name, directory, development port and exposes.
The dashboard exposes only ./routes and satisfies the RemoteRoutes contract in
@rd/platform. Production builds emit mf-manifest.json and the exposed-module type
archive. Type hot-reload is disabled: manifests are discovered only at runtime,
and development type generation otherwise creates a reload loop with this plugin
version. The plugin's CommonJS entry is loaded from the ESM preset because its
published ESM entry references require under Node 22.

The Vitest preset resolves ESM MUI entries and one React 18.3 runtime for the
tests. The Rspack preset also aliases React and React DOM, including subpaths, to
each v2 app's declared versions. (Both guarded against the legacy React 18.2 stack
that shared the hoisted workspace until 26 November 2026.)

## Shell navigation and feedback

Remotes expose lazy `routes` and a `services` array through `./routes`. Dashboard
registers its own service entries. Service entries supply a code, display name, icon
and path, with an optional entitlement and report service code. The shell uses
enabled entitlements to filter its Services menu and the longest matching service
path to label breadcrumbs. The desktop top bar groups services by task and offers
direct links to Home, Reports, Statement and entitled Settlement. The avatar
opens account and security actions. Mobile uses the bottom bar and drawer.
Deploy the shell and remotes together when changing the route contract.

The host's shared API store publishes rejected RTK Query payloads to the shell's
toast queue. Use `isInlineApiError` from `@rd/platform` to identify field errors
and session redirects. Shared transaction screens can use `ResultDialog` for
live status updates and `StepperForm` for controlled multi-step forms.

`SearchSelect<T>` accepts typed options and a controlled selection. Give it a
label, a stable option key and a label for each option. Use
`getOptionSearchText` to include searchable fields that aren't part of the
option label, and `renderOption` to supply primary and secondary text, an icon
or a trailing chip. The field opens on focus and supports keyboard selection.
It starts empty when the selection is null and disables browser autofill.

Pass `onSearch` for server-filtered options. It receives trimmed queries after
300 ms once the input meets `minChars` (two by default). Supply `loading` while
fetching. BBPS uses `showOptionsBelowMinChars` to offer the first category page
before agents type a full query, with up to three popular billers on wide, tall
viewports. DMT, AePS and recharge filter locally. DMT keeps
the saved list for account management when there are five or fewer beneficiaries
or the search is empty. Recharge keeps the category tabs and plan cards for
browsing.

`createTransaction` is a thunk. Its money-form errors bypass the automatic RTK
Query toast bus, so service apps show them through `ResultDialog` or
`useToast().notify`. The federation singletons `@rd/ui` and `@rd/api-client`
share the toast context and API error bus across the shell and remotes. Calling
`reportApiError` from a remote reaches the host's toast bridge.

## Tokens

Edit only the JSON sources in `packages/tokens` (`tokens.json`, `brand.json`, `fintech.json`, `palettes.json`). Then run `pnpm gen:tokens`. Never hand-edit generated outputs.

## API generation and mocks

```sh
pnpm api:generate
pnpm api:check
```

@rtk-query/codegen-openapi generates the health/readiness endpoints from
contracts/bff-api/openapi.json. The same script generates deterministic successful
MSW responses from those response schemas. The small mock generator currently
covers the primitive/object/array/enum schemas used by this contract; expand it
with explicit fixtures as business APIs arrive. The check compares generated
content in memory and fails on drift without rewriting files.

The host provides one `ApiStoreProvider` around the shell and federated remotes;
standalone remotes provide their own store. `SessionProvider` bootstraps `/portal/auth/v1/me`:
an active response supplies the agent, `TWO_FACTOR_REQUIRED` loads `/portal/auth/v1/2fa`,
and a 401 gives an anonymous session. Guards redirect anonymous users to
`/login`, pending users to their factor page, and active users to the shell.
Login, factor verification and PIN/TPIN setup refresh the session; logout and an
expired session clear the RTK Query cache. Password recovery is anonymous; PIN
recovery requires an active session and revokes sessions after reset.

Requests include cookies, a new request ID and the CSRF preflight header. GET/HEAD
requests receive at most one retry after a 429/503 Retry-After delay of up to
60 seconds. Longer delays and writes return the original error without an early
retry. Cancellation interrupts the wait. No automatic retries of writes occur.

The shared Rspack preset copies the installed MSW worker into development output.
There are no checked-in worker copies, and production output excludes mocks.
With `flags.mockApi` enabled, the `apiMockScenario` query parameter selects
stateful auth scenarios: `success`, `invalid-credentials`, `captcha-invalid`,
`rate-limit`, `otp-expired`, `otp-limit`, `session-expired`, `server-error`,
`pending-otp`, `pending-pin` (OTP and PIN offered) and `first-login` (PIN and TPIN setup). Mock factor codes are `123456`.
The real BFF harness disables mocks and reads OTPs through the fixture inbox.

## Reports and Today history

Service apps can render `<TodayHistory service="recharge" />` from
`@rd/history` in their Today tab. Use `"bc"` for Money transfer. Pass an
optional `title` and `renderActions(row)` for actions beside Invoice, such as
cancelling a pending credit request. The tab filters the current IST day.
The shell's transaction event stream invalidates the report cache through
the Transaction and Credit list tags.

For Reports, use `istRange(period)` with `today`, `yesterday`, `last7`, or
`thisMonth`. The helper and `istToday()` return dates in `YYYY-MM-DD`.
Pass inclusive IST dates to `useReport({ service, from, to, state, limit })`. Pass its
`rows`, `loading`, `failed` and `retry` to `ReportTable`. Build the
`pagination` prop with the hook's `page`, `hasNext`, `onNext` and
`onPrevious`, plus the current `limit` and `onLimitChange`. Limits are
10, 25 or 50. An omitted `state` includes all statuses. Changing any
query argument resets pagination. `reportColumns(service)` returns the
ordered column definitions used by the table.

Set the selected row in `ReportTable.onInvoice(row)` and render
`<InvoiceDialog service={service} row={row} onClose={close} />` while it
is selected. A payment result can open the dialog with `id` in place of
`row`. Credit invoices use the full UTR from the report row. Seeded MSW
payment report rows need a matching transaction detail fixture to open an invoice.

## Auth browser tests

Use Node 22, installed dependencies, Docker and Playwright Chromium. The local
command creates disposable Postgres and Redis containers, provisions fictional
fixtures, starts the BFF and frontend, and cleans up after the run:

```sh
pnpm test:v2:auth
```

For the macOS local deployment, follow the local deployment section of
`deploy/RUNBOOK.md`, then run `pnpm test:v2:local`. It uses the deployed HTTPS
origins and dedicated local fixtures, rather than starting development servers.

For a test server, follow the [test-server auth section of the runbook](../deploy/RUNBOOK.md#test-server-auth-test-server-only). Set `E2E_TARGET=test-server`,
`E2E_BASE_URL`, `E2E_API_URL`, `E2E_INBOX_SSH`, `TEST_FIXTURE_PASSWORD`,
`TEST_FIXTURE_PIN`, and `TEST_FIXTURE_TPIN` in the environment; keep
credentials out of shell history and logs. The inbox SSH account is restricted
to reading one OTP. Browser tests also require `E2E_RESET_SSH`, a second SSH
account whose key can only run `rudra-test-fixtures-reset` (no arguments; it runs
`rudra-test-agents --reset`). Install it with step 5 of the test-server auth section in
`deploy/RUNBOOK.md`; never give reset access to the inbox key. Tests reset fixtures
before each case and revoke the current session in the expiry case, so they must
run exclusively against dedicated test fixtures. The harness API spec alone does
not require the reset account.

## Checks

Gate and browser test commands are in the [handover guide](HANDOVER.md#build-test-and-verify).

To manually check deployment URL changes without a rebuild:

1. Build once with `pnpm frontend:build`.
2. Serve dashboard/dist from two different HTTP addresses with asset CORS enabled.
3. Serve shell/dist and edit only its config.json remote URL to the second address.
4. Reload /dashboard and confirm in Network that the manifest and remoteEntry.js
   come from the second address. The shell bundle must remain unchanged.

The shell unit test also verifies that a changed manifest URL is passed to the
runtime registry on the next startup. Route and remote failures have separate
boundaries; an unavailable remote leaves the shell layout available.

OTP issue responses provide `resendIn` and `sendsLeft`. Login and recovery show the cooldown and remaining resends, and disable resending when the cap is reached. A 429 uses `Retry-After`.
