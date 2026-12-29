export function overview(version, pages) {
  const services = pages
    .map(({ file, title, count }) => `| [${title}](${file}.md) | ${count} |`)
    .join("\n");
  return `# Java Core handover

This pack describes Core OpenAPI ${version}, the HTTP interface between the Node
BFF and Java Core. Core owns wallet balances, the ledger, transaction state and
payment-partner integrations. The BFF owns agent identity and calls Core on the
portal's behalf. The simulator implements the Core interface for local testing.

See the [OpenAPI document](../../contracts/core-api/openapi.json), the
[Core contract](../CORE_CONTRACT.md) and the [BFF HTTP client](../../bff/src/core/http-client.ts).

## Recent changes (drafts 31 to 53)

- \`1.0.0-draft.53\` — Re-KYC creation accepts an optional \`assistedByRef\` to replace the inherited reference.
- \`1.0.0-draft.52\` — Assisted onboarding adds an opaque \`assistedByRef\` UUID to creation, application and KYC review detail.
- \`1.0.0-draft.51\` — PG adds card biller listing and bill fetch, with optional \`billerId\` and \`fetchRef\` on payment OTP and card session requests.
- \`1.0.0-draft.50\` — KYC changes can include the prior document decision and case field. Rejection requires a rejected document or field. Reason errors distinguish unknown, retired, invalid scope and protected codes.
- \`1.0.0-draft.49\` — KYC review detail can show document changes, removed types and changed field paths against the source review.
- \`1.0.0-draft.48\` — KYC adds document remarks, bilingual reason labels and versioned reason creation, editing, retirement and restoration.
- \`1.0.0-draft.47\` — The version bump alone changed nothing for Java. Later edits under the same version added registration field rules including \`timeNotFutureIfToday\`, option flags and \`hasFlag\`.
- \`1.0.0-draft.46\` — Registration adds option listing, reading and submitting steps, and in-app redirects.
- \`1.0.0-draft.45\` — Agent writes can carry a JSON \`X-Agent-Geo\` header using \`CaptureGeo\`.
- \`1.0.0-draft.44\` — Devices add subscription status, recipient lookup, dispatch creation, history and receipt reads.
- \`1.0.0-draft.43\` — CMS adds employee lookup and cash pickup with a quote, initiation, status, OTP verification and resend.
- \`1.0.0-draft.42\` — Network transfers add member balances, reversal eligibility, separate reversal consent and direct-member reversals.
- \`1.0.0-draft.41\` — DMT transfer quotes require at least 10,000 paise.
- \`1.0.0-draft.40\` — PG Inter FT report actions can supply \`counterpartyId\` and \`remainingPaise\` in pull context.

- \`1.0.0-draft.39\`: DMT split transfers with chunk reads, sender configuration and
  bank master; AePS limits, Cash Deposit and customer intents with OTP and agent eKYC
  proofs; merchant Dynamic QR. See [Money parity](money-parity.md).
- \`1.0.0-draft.38\`: onboarding parity fields and document types. See
  [Onboarding parity](onboarding-parity.md).
- \`1.0.0-draft.37\`: PG wallet transfers (sender and vendor IMPS, Intra FT, Inter FT)
  and hosted wallet top-ups. See [PG transfers](pg-transfers.md).
- \`1.0.0-draft.36\`: PG Settle Now customers (OTP, DigiLocker, email), penny-drop
  accounts, category limits and scheme fees, Settle Later PG wallet and payouts,
  stats and server-driven reports. See [PG parity](pg-parity.md).
- \`1.0.0-draft.35\`: OTT plans, DTH subscriber lookup, BBPS consent and complaints,
  insurance renewal partners and redirect.
- \`1.0.0-draft.34\`: payment histories list successful transactions only; the
  \`status\` filters are gone.
- \`1.0.0-draft.33\`: manual settlement accounts, quick-add name checks, the settlement
  bank directory and idempotent edits to pending credit requests. See
  [Settlement and credit](settlement-credit-draft-33.md).
- \`1.0.0-draft.32\`: \`by-client-ref\` lookups for CMS, LIC, PG and network transfers,
  so the BFF can resolve an unknown outcome without resubmitting.
- \`1.0.0-draft.31\`: the OpenAPI security scheme is \`mutualTLS\`.

Some operations share one error set in OpenAPI. Where the simulator never returns a
declared status for an operation, its page says so instead of showing a wire example.

### Previous (\`1.0.0-draft.30\`)

- \`POST /v1/bbps/payments/quote\` fixes the convenience fee, total wallet debit
  and whether payer details are required. New BBPS payments carry the quote reference.
- BBPS bill fetch can return a card network and last four digits. See the
  [draft.30 BBPS handover note](bbps-draft-30.md) for the porting gaps.

### Previous (\`1.0.0-draft.29\`)

- \`POST /v1/onboarding/applications/{applicationId}/submit\` takes optional
  \`captureContext\` for new onboarding and re-KYC. Store the snapshot atomically
  with the pending review and return it in \`GET /v1/kyc/reviews/{reviewId}\`.
  The BFF supplies \`serverIp\` and the captured device, location and geocode.
  Exclude \`captureContext\` from the idempotency fingerprint. A replay returns
  the original receipt and keeps the first request's context.
  Older reviews can omit the field. Keep capture data out of logs.
- API values are English. Use codes for choices, Latin script for free text
  and English geocoding.

### Previous (\`1.0.0-draft.28\`)

- \`PUT /v1/onboarding/applications/{applicationId}/sections\` (address) and \`OnboardingApplication.sections.address\`: added optional \`entryMode\` (\`"lookup" | "manual"\`, default \`"lookup"\`) so applicants who enter their state, district, and tehsil manually carry the flag end-to-end; a subsequent lookup-mode save resets it to \`"lookup"\`.
- \`GET /v1/kyc/reviews/{reviewId}\`: added optional \`addressEntryMode\` (\`"lookup" | "manual"\`) and \`captured\` address \`entry_mode\` field so KYC officers can see when an address was entered manually and verify it against the address proof.

Previous (\`1.0.0-draft.27\`): \`returnUrl\` and \`openInBrowser\` on hosted wallet and eSign attempts.

## Operations

| Path group | Operations |
| --- | ---: |
${services}
| **Total** | **${pages.reduce((total, page) => total + page.count, 0)}** |

The service pages include the request fields, representative wire payloads and how to
exercise each documented response status. Credit decisions share the transaction path
group. Agent-scoped routes (\`/v1/agents/{agentId}/...\`) are listed on the page for
their service; wallet, statement, refund and commission routes stay on the agents page.

## Connection

- The BFF uses \`CORE_BASE_URL\` (local default \`http://127.0.0.1:3201\`). For Java,
  set it to the private HTTPS origin and configure the production mTLS files.
- Core validates the BFF client certificate. The BFF verifies the Core server with
  \`CORE_TLS_CA_FILE\` and presents \`CORE_TLS_CERT_FILE\` and \`CORE_TLS_KEY_FILE\`.
  OpenAPI declares \`mutualTLS\`.
- For agent writes, the BFF sends the validated device fix as JSON in
  \`X-Agent-Geo\` when available. See [agent location](../CORE_CONTRACT.md#agent-location-on-writes-draft-45).
- Send \`X-Request-ID\` on every call. The simulator echoes it in the response header,
  and errors echo it in \`problem.requestId\`. Propagate \`traceparent\` when supplied.
  The BFF sends \`Accept: application/json\` and uses \`Content-Type: application/json\`
  for JSON bodies.
- On \`POST /v1/transactions\`, set \`Idempotency-Key\` to the body’s \`clientRef\` UUID.
  The key is global and bound to the agent. A new create returns 201. An identical
  replay returns 200 with the current state. Reusing the key with a different
  payment intent returns 409. Concurrent duplicates must create one transaction.

## Errors, dates and pagination

- Errors use RFC 9457 \`application/problem+json\` with \`type\`, \`title\`, integer
  \`status\`, \`code\`, \`detail\` and \`requestId\`. A create response of 503 with
  \`Retry-After\` means Core created nothing. A new transaction can return HTTP 201
  with a failed state and a business reason such as insufficient funds.
- Amounts are integer paise in INR and must fit JavaScript’s safe integer range.
  CMS cash pickup accepts whole rupees in the \`rupees\` input only.
  Transaction amounts are generally positive and capped at 100,000,000 paise.
  AePS balance and mini statement use zero. A settlement payout can exceed the
  cap by the quoted fee and GST.
- Timestamps are ISO 8601 UTC with a trailing \`Z\`. Use Asia/Kolkata for business
  calendar dates and cutoffs, including AePS daily authentication and settlement
  limits.
- Treat all cursors as opaque. Statement pages default to 50 items (max 100) in an
  inclusive window of at most 93 days. Transaction lists default to 100 (max 500)
  in an update window of at most 31 days. The change feed defaults to 100 (max 500).
  Pass \`nextCursor\` as \`after\` even on empty feed pages. Core delivers changes at
  least once, in commit order, and retains them for at least seven days. Several
  entries can carry the latest state of the same transaction.
- Avoid logging payloads with customer identifiers or biometric data. The example
  PID blocks and account data are simulator fixtures.

## Timeouts and retries

The BFF defaults to 8 seconds per create attempt (\`CORE_TIMEOUT_MS\`) and 3 seconds
per attempt for every other operation (\`CORE_READ_TIMEOUT_MS\`, including POST and
DELETE). The default bulkhead limit is 20 (\`CORE_BULKHEAD_LIMIT\`). The circuit breaker
defaults to 50% failures over a volume of 10 and a 30-second reset window.

The BFF retries GET once after 100–300 ms for connection failures classified as
\`connect_failed\` or HTTP 503 with a missing or at-most-one-second \`Retry-After\`.
Writes get one attempt. If create times out or its outcome is unknown, the BFF
keeps it pending and looks it up by \`clientRef\`. The BFF normally sets \`deadline\`
60 seconds ahead. Core must never start the payment after that deadline. A lookup
404 after the deadline must mean that the transaction never started.

## Sandbox kit

To run the full portal stack (BFF, worker, admin API, portal shell, remotes, admin web and KYC web) against your Java Core sandbox or the built-in simulator in Docker Compose, see the [sandbox kit guide](../../deploy/sandbox/README.md).

## Simulator setup

Start the simulator with the [BFF setup instructions](../../bff/README.md). Use a
disposable local/test instance and fresh fixture IDs. Replace fixed example time
windows with windows that contain your activity and replace each create deadline
with a timestamp in the near future. Use returned IDs and unexpired references in
later calls. Keep the example request ID to see the same value in a problem body.

On the simulator origin, \`POST /_sim/wallets\` with a JSON body such as
\`{ "agentId": "42953e99-d24f-4878-a13e-832729b77916", "balance": 100000 }\`.
Use a separate unseeded agent with \`SIM_AUTO_WALLETS=false\` for missing-wallet tests.
Control paths are simulator-only. See the
[control schema](../../bff/src/core/contract/simulator-control.ts).

### Transaction scenarios

For create, \`POST /_sim/scenarios\` with JSON such as
\`{ "service": "recharge", "scenario": "pending_success", "remaining": 1, "pendingMs": 3000 }\`.
Add \`agentId\` to target one agent. Use \`latencyMs\` explicitly for rules that delay
the response. The newest matching rule wins. In the absence of a rule, the paise
suffix selects a scenario (for BC transfer and settlement payout, use the principal
before fees). The table assumes a funded wallet and valid request. Credit requests
ignore the rules and suffixes. AePS zero-amount enquiries ignore the rules.

| Paise suffix | Scenario | Expected outcome |
| --- | --- | --- |
| Other | \`success\` | 201 with state \`success\`. |
| 11 | \`pending_success\` | 201 pending, then success after about 3 seconds. |
| 12 | \`pending_failure\` | 201 pending, then failed with \`PARTNER_DECLINED\`. A debit hold is released. |
| 13 | \`failure\` | 201 failed with \`PARTNER_DECLINED\`. |
| 14 | \`reversal\` | 201 success, then reversed with \`PARTNER_REVERSED\`. The feed shows the update. |
| 15 | \`slow\` | 201 success after about 3 seconds. |
| 16 | \`timeout\` | The simulator commits pending before its 15-second response delay. The BFF times out and can recover via lookup. |
| 17 | \`unavailable\` | 503 \`SERVICE_UNAVAILABLE\` with \`Retry-After: 5\`. Lookup by client reference returns 404. |

To exercise a business rejection outside the scenario rules, submit an otherwise
valid recharge with a past deadline for \`DEADLINE_EXCEEDED\`, or use an amount above
the wallet’s available balance for \`INSUFFICIENT_BALANCE\`. Both return 201 with state
\`failed\`.

### Reproducing unavailable responses

The simulator can emit the documented 503 directly on transaction create. For the
other operations, use this local HTTP stub and send the operation’s request to
port 3202 to reproduce the wire response.

\`\`\`sh
node --input-type=module <<'JS'
import { createServer } from "node:http";

createServer((request, reply) => {
  reply.writeHead(503, {
    "Content-Type": "application/problem+json",
    "Retry-After": "5",
  });
  reply.end(JSON.stringify({
    type: "about:blank",
    title: "Service unavailable",
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    detail: "Service unavailable",
    requestId: request.headers["x-request-id"],
  }));
}).listen(3202, "127.0.0.1");
JS
\`\`\`

## Contract test

With dependencies installed, run from the repository root against a Java sandbox.
The command requires \`CORE_CONTRACT_BASE_URL\` and reports passes, failures and
skips by suite and test.

\`\`\`sh
CORE_CONTRACT_BASE_URL=https://your-java-sandbox \\
CORE_CONTRACT_AGENT_ID=your-sandbox-agent-uuid \\
pnpm core:conformance
\`\`\`

Run a single service suite with a filter argument:

\`\`\`sh
CORE_CONTRACT_BASE_URL=https://your-java-sandbox \\
pnpm core:conformance -- conformance/pg
\`\`\`

| Environment variable | Value |
| --- | --- |
| \`CORE_CONTRACT_BASE_URL\` | Required Core sandbox URL. The spec sends requests to its \`/v1\` routes. |
| \`CORE_CONTRACT_AGENT_ID\` | UUID of a funded sandbox agent with no AePS authentication on the test day. Without this, the spec uses generated UUIDs. |
| \`CORE_CONTRACT_RECHARGE_NUMBER\` | Test mobile number for recharge and lookup. |
| \`CORE_CONTRACT_RECHARGE_OPERATOR\` | Test operator code for postpaid recharge. |
| \`CORE_CONTRACT_BBPS_BILLER\` | Test biller ID. |
| \`CORE_CONTRACT_BBPS_PARAMS\` | Account lookup parameters for the test biller, as a JSON object with string values. |
| \`CORE_CONTRACT_AEPS_AADHAAR\` | Test Aadhaar accepted by the sandbox. |
| \`CORE_CONTRACT_AEPS_PID\` | Test PID data accepted by the sandbox. |
| \`CORE_CONTRACT_CMS_BILLER\` | Test CMS biller ID for fetch, quote and payment (\`conformance/cms\`). |
| \`CORE_CONTRACT_CMS_FIELDS\` | CMS reference lookup parameters as a JSON object with string values (\`conformance/cms\`). |
| \`CORE_CONTRACT_LIC_POLICY\` | Test LIC policy number for fetch, quote and payment (\`conformance/insurance\`). |
| \`CORE_CONTRACT_LIC_EMAIL\` | Policyholder email for LIC fetch (\`conformance/insurance\`). |
| \`CORE_CONTRACT_LIC_DOB\` | Policyholder birth date (\`YYYY-MM-DD\`) for LIC fetch (\`conformance/insurance\`). |
| \`CORE_CONTRACT_PG_BIN\` | Test 6–8 digit card BIN for BIN lookup, card quote and card session (\`conformance/pg\`). |
| \`CORE_CONTRACT_PG_RETURN_URL\` | Optional HTTPS portal return URL for PG session creation (\`conformance/pg\`). |
| \`CORE_CONTRACT_PG_ACCOUNT_NUMBER\` | Test bank account number for PG beneficiary registration (\`conformance/pg\`). |
| \`CORE_CONTRACT_PG_IFSC\` | Test IFSC for PG beneficiary registration (\`conformance/pg\`). |
| \`CORE_CONTRACT_PG_ACCOUNT_OTP\` | Test 6-digit OTP to verify a PG beneficiary (\`conformance/pg\`). |
| \`CORE_CONTRACT_UPI_MOBILE\` | Customer 10-digit mobile for UPI quote and collection create (\`conformance/upi\`). |
| \`CORE_CONTRACT_DISTRIBUTOR_ID\` | UUID of a funded distributor (manager) agent with active sub-agents (\`conformance/network\`, \`conformance/subagents\`). |
| \`CORE_CONTRACT_NETWORK_MEMBER_ID\` | UUID of an active sub-agent in \`CORE_CONTRACT_DISTRIBUTOR_ID\`'s network (\`conformance/network\`). |
| \`CORE_CONTRACT_NETWORK_OTHER_MOBILE\` | 10-digit mobile or UUID of an active sub-agent in another distributor's network (\`conformance/network\`). |
| \`CORE_CONTRACT_SUBAGENT_MOBILE\` | Unused 10-digit mobile for sub-agent creation (\`conformance/subagents\`). |
| \`CORE_CONTRACT_DEVICE_MODEL\` | Optional available model ID from \`/v1/devices/catalogue\` (\`conformance/devices\`). |
| \`CORE_CONTRACT_KYC_AADHAAR\` | Test Aadhaar accepted by sandbox eKYC (\`conformance/kyc\`). |
| \`CORE_CONTRACT_KYC_OTP\` | Test 6-digit Aadhaar OTP accepted by sandbox eKYC (\`conformance/kyc\`). |
| \`CORE_CONTRACT_KYC_PID\` | Test RD-service PID payload accepted by sandbox eKYC (\`conformance/kyc\`). |
| \`CORE_CONTRACT_KYC_DEVICE_INFO\` | Optional JSON \`{ dpId, rdsId, mi, dc }\` device info for eKYC (\`conformance/kyc\`). |
| \`CORE_CONTRACT_KYC_REVIEW_ID\` | Pending KYC review ID for classify, decide and correction checks (\`conformance/kyc-reviews\`). |
| \`CORE_CONTRACT_KYC_ACTOR_REF\` | Optional staff \`actorRef\` for KYC review mutations (\`conformance/kyc-reviews\`, \`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_MOBILE\` | Unused 10-digit applicant mobile for onboarding (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_PAN\` | Test PAN for onboarding (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_AADHAAR\` | Test Aadhaar for onboarding eKYC (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_OTP\` | Test 6-digit Aadhaar OTP for onboarding (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_PINCODE\` | Optional 6-digit postal code accepted by \`/v1/onboarding/lookups/pincodes\` (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_IFSC\` | Optional IFSC accepted by \`/v1/onboarding/lookups/ifsc\` (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_ACCOUNT\` | Optional bank account number for onboarding penny-drop (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_NAME\` | Optional applicant/holder name matching the test PAN (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_ONBOARDING_AUTO_ESIGN\` | Set to \`1\` if the sandbox auto-resolves hosted eSign on poll so \`submit\` and \`rekyc\` run externally (\`conformance/onboarding\`). |
| \`CORE_CONTRACT_TLS_CERT_FILE\` | Client certificate PEM file. Set together with the key to enable mTLS. |
| \`CORE_CONTRACT_TLS_KEY_FILE\` | Client private key PEM file. Set together with the certificate. |
| \`CORE_CONTRACT_TLS_CA_FILE\` | Optional CA bundle PEM file for server verification. Defaults to Node's trusted CAs. |
| \`CORE_CONTRACT_OPENAPI_URL\` | Optional full HTTP(S) URL of the served JSON document, for example \`https://your-java-sandbox/v3/api-docs\`. It must be absolute. |

Override fixture values where the sandbox differs from the simulator defaults.
The wallet test expects spendable funds above 1,000 paise and below 99,999,900
paise. The sandbox needs equivalent amount-trigger behavior for the transaction
scenarios. The AePS test uses the first IIN returned by the bank catalogue.

With mTLS enabled, use HTTPS for the Core and OpenAPI URLs. The same certificate,
key and CA apply to every request, including the timeout and lookup probes. Use
absolute PEM file paths, or paths relative to \`bff/\`, where the command runs.

Set \`CORE_CONTRACT_OPENAPI_URL\` to compare the served OpenAPI 3.0 or 3.1 JSON
against [the published contract](../../contracts/core-api/openapi.json).
The check covers every published method and path, request parameters and bodies,
and response statuses, media types, headers and schemas. Missing operations and
incompatible schema changes fail the check. Extra operations and compatible
schema changes appear in the report. Requests must still accept the published
inputs, and responses must fit the published schemas. The check resolves
non-recursive local references and treats schema changes it cannot establish as
compatible as failures. With the URL unset, Vitest skips this check.

### Sandbox vs simulator-only suites

- **Sandbox + simulator** (\`spec/core-contract.spec.ts\` and \`spec/conformance/*.spec.ts\`):
  Served OpenAPI check, AePS, Recharge, BBPS, Ledger/transactions/change feed, Credit,
  CMS (\`conformance/cms\`), Insurance (\`conformance/insurance\`), PG (\`conformance/pg\`),
  UPI (\`conformance/upi\`), Network (\`conformance/network\`), Sub-agents (\`conformance/subagents\`),
  Devices (\`conformance/devices\`), Agent KYC (\`conformance/kyc\`), Back-office KYC reviews
  (\`conformance/kyc-reviews\`), and Agent onboarding/re-KYC (\`conformance/onboarding\`). Cases that
  require sandbox-specific inputs skip automatically via \`it.skipIf\` when their \`CORE_CONTRACT_*\`
  variable is unset externally.
- **Simulator-only** (\`describe.skipIf(Boolean(CORE_CONTRACT_BASE_URL))\`):
  Settlement and BC / domestic money transfer (\`spec/core-contract.spec.ts\`), plus the
  \`(simulator fixtures)\` blocks in each \`spec/conformance/*.spec.ts\` file that rely on
  \`/_sim/*\` control endpoints, hosted checkout stubs, or direct database time/corruption edits.
  Agent refund and commission reads (\`agent-reports\`) remain simulator-tested only.

### Known gaps

These gaps remain open for external Core sandboxes; an optional \`/v1/sandbox/...\` test-hook
convention (disabled outside sandbox) has been proposed in
[question 97](../CORE_CONTRACT.md#open-questions-for-java):

- **Hosted browser flows (PG checkout, Onboarding wallet & eSign)**: \`createPgSession\`,
  \`startOnboardingWallet\`, and \`startOnboardingEsign\` return a hosted \`redirectUrl\` with no
  public \`/v1\` route to complete the attempt; external sandboxes cannot exercise post-payment PG
  states or new onboarding \`submit\` purely via \`/v1\` unless the sandbox auto-resolves test
  attempts on poll.
- **UPI customer payment trigger**: \`createUpiCollection\` stays \`pending\` until an external
  customer pays or the QR expires; there is no public \`/v1\` trigger for payment, failure, or
  late-payment transitions (\`/_sim/upi/*\` is simulator-only).
- **Sub-agent activation & distributor setup**: \`createSubAgent\` starts \`pending\` and
  \`setSubAgentStatus\` rejects \`pending\` with \`409 SUBAGENT_STATUS_LOCKED\`; no public \`/v1\`
  route activates a pending sub-agent or promotes an agent to distributor (\`/_sim/subagents/seed\`
  is simulator-only).
- **Device fulfillment transitions**: \`createDeviceBooking\` has no public \`/v1\` route to advance
  orders to \`dispatched\`, \`delivered\`, \`cancelled\`, or \`refunded\` (\`/_sim/devices/dispatch\`
  is simulator-only).
- **Partner KYC seeding & simulator record synthesis**: There is no public \`/v1\` route to assign
  managed partner KYC items (\`/_sim/kyc/partners\` is simulator-only). OpenAPI now declares
  \`404 KYC_RECORD_NOT_FOUND\` on \`getAgentKycRecord\` and \`getPartnerKycRecord\`, while the
  simulator continues to synthesize records for any agent UUID to support test fixtures and e2e
  suites.

## Regenerate

Run from the repository root with the existing workspace dependencies installed.

\`\`\`sh
pnpm core:handover
pnpm exec prettier --check 'docs/core-handover/*.md'
\`\`\`

The export regenerates the pages before copying the pack. The generator reads \`contracts/core-api/openapi.json\`. It validates the examples'
parameters, bodies and documented response headers against the published schemas
before writing any pages. Update the example fixtures when adding an operation or
changing a status or schema. The simulator scenarios also describe runtime rules
that cannot be inferred from JSON Schema, including case-specific fixture setup.

## Open questions for Java

See the [consolidated list and current behaviour](../CORE_CONTRACT.md#open-questions-for-java).
`;
}
