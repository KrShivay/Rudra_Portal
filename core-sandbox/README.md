# Core simulator sandbox

From the repository root, install Docker with the Compose plugin. For the conformance runner also install Node 22, pnpm 11.13.1, and the workspace dependencies (`pnpm install --frozen-lockfile`). Start the sandbox with:

```sh
docker compose -f core-sandbox/docker-compose.yml up --build
```

The base URL is `http://localhost:3291`. The port is published only on the host loopback interface. This disposable sandbox uses HTTP without mTLS; exercise mTLS against your Core. Its control endpoints and fictional database credentials are for local testing only. Startup migrates the simulator database and seeds a wallet and a pending KYC review through simulator controls. The database persists between restarts; startup resets the example wallet balance to 100000 paise.

Explore all operations in the [OpenAPI document](../contracts/core-api/openapi.json) and the [handover pages](../docs/core-handover/README.md), including examples, required fields and simulator scenarios. The example agent is `42953e99-d24f-4878-a13e-832729b77916`.

```sh
BASE=http://localhost:3291
AGENT=42953e99-d24f-4878-a13e-832729b77916
curl -H 'X-Request-ID: sandbox-wallet' "$BASE/v1/agents/$AGENT/wallet"
curl -G -H 'X-Request-ID: sandbox-statement' \
  --data-urlencode 'from=2020-01-01T00:00:00Z' \
  --data-urlencode 'to=2099-01-01T00:00:00Z' "$BASE/v1/agents/$AGENT/statement"
curl -H 'X-Request-ID: sandbox-reviews' "$BASE/v1/kyc/reviews?status=pending"
```

Create a recharge with a fresh UUID and a deadline in the near future. Save the same body and key to replay it; poll by client reference after a timeout. The example uses Node to generate portable values:

```sh
REF=$(node -e 'console.log(require("crypto").randomUUID())')
DEADLINE=$(node -e 'console.log(new Date(Date.now()+60000).toISOString())')
BODY=$(printf '{"clientRef":"%s","agentId":"%s","amount":29900,"deadline":"%s","service":"recharge","details":{"kind":"postpaid","operatorCode":"FICTIONAL","number":"9876543210"}}' "$REF" "$AGENT" "$DEADLINE")
curl -X POST "$BASE/v1/transactions" -H 'Content-Type: application/json' \
  -H 'X-Request-ID: sandbox-create' -H "Idempotency-Key: $REF" -d "$BODY"
curl -H 'X-Request-ID: sandbox-status' "$BASE/v1/transactions/by-client-ref/$REF"
```

For BBPS fee, payer and card fixtures see the [draft.30 handover note](../docs/core-handover/bbps-draft-30.md).

To clear all simulator data and restore the example fixtures, run:

```sh
curl -X POST "$BASE/_sim/reset"
curl -X POST "$BASE/_sim/wallets" -H 'Content-Type: application/json' \
  -d "{\"agentId\":\"$AGENT\",\"balance\":100000}"
curl -X POST "$BASE/_sim/kyc/reviews/seed" -H 'Content-Type: application/json' \
  -d "{\"agents\":[{\"agentId\":\"$AGENT\",\"mobile\":\"9999000001\"}]}"
```

Reset removes all transactions and other simulator data. See the [control schema](../bff/src/core/contract/simulator-control.ts) for targeted fixtures and scenarios. Auto-created wallets let the runner use fresh agent IDs.

Run conformance from the repository root:

```sh
CORE_CONTRACT_BASE_URL=http://localhost:3291 pnpm core:conformance
```

The served OpenAPI comparison is skipped unless `CORE_CONTRACT_OPENAPI_URL` is set; this sandbox does not serve the document. The runner does not cover DMT, settlement, Wave 2/3 services, back-office KYC reviews, or onboarding and re-KYC. See [contract test coverage and environment variables](../docs/core-handover/README.md#contract-test) before running against Java Core.
