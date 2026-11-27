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
  The OpenAPI security scheme still contains a bearer placeholder. The current
  production BFF config and client use mTLS.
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

### Not covered by the runner

The following operations are exercised only against the simulator. The optional
OpenAPI check still checks their published definitions.

- DMT
- Settlement
- Wave 2 and 3 operations for devices, KYC, sub-agents, UPI, card payments, cash
  collection, insurance and network
- Back-office KYC reviews (draft.19)
- Agent onboarding and re-KYC (draft.20)
- Staff profile corrections with a new KYC review (draft.21)
- Final KYC review decision feed for portal provisioning (draft.22)
- Re-KYC reuse of a signed agreement on file (draft.23)

## Regenerate

Run from the repository root with the existing workspace dependencies installed.

\`\`\`sh
node docs/core-handover/generate.mjs
pnpm exec prettier --check 'docs/core-handover/*.md'
\`\`\`

The generator reads \`contracts/core-api/openapi.json\`. It validates the examples'
parameters, bodies and documented response headers against the published schemas
before writing any pages. Update the example fixtures when adding an operation or
changing a status or schema. The simulator scenarios also describe runtime rules
that cannot be inferred from JSON Schema, including case-specific fixture setup.

## Questions for the Java team

- Which certificate authorities, service identities and rotation process will Core
  use, and when will the OpenAPI security scheme describe mTLS?
- Which operation-specific error codes and statuses should OpenAPI declare?
  The shared problem schema lists codes globally. HTTP 500 \`INTERNAL_ERROR\`
  appears in the contract guide but lacks per-operation OpenAPI entries. Some
  malformed path parameters produce simulator 422s on operations where OpenAPI
  omits 422.
- Which calls can return 503 and should they always include \`Retry-After\`?
  A simulator control covers create only.
- What constitutes an identical replay? The simulator excludes the deadline
  from the fingerprint and ignores AePS capture and Aadhaar fields in that
  comparison. Confirm the exact fields, including fields excluded for biometric
  retries.
- Should transaction path IDs be arbitrary opaque strings or UUIDs? The simulator
  stores UUIDs even where OpenAPI allows any string up to 64 characters.
- Can Core guarantee change-feed retention, commit ordering and at-least-once
  delivery? How will it enforce create deadlines across clock skew and concurrent
  attempts?
- How will Core provision wallets, set transaction limits, and provide equivalent
  sandbox fixtures?

See the [full Core contract review](../CORE_CONTRACT.md#questions-for-the-java-team).
`;
}
