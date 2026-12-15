# Settlement and wallet credit in Core draft 33

The [Core contract](../CORE_CONTRACT.md) specifies the settlement account lifecycle and credit edit semantics. The [Core OpenAPI](../../contracts/core-api/openapi.json) has the request and response schemas.

## Settlement

Use the existing verification transaction before quick add. Check its reference and the entered holder name with `POST /v1/settlement/accounts/check`. A response with `otpFlag: 1` makes the BFF prompt the agent to send an OTP to their registered mobile. The BFF issues the code after the agent confirms. The BFF attests verification when it calls `POST /v1/settlement/accounts`. Core stores the verified name and consumes the reference when it inserts the account.

`POST /v1/settlement/accounts/manual` accepts the agent, bank name, account number, IFSC, holder name and slip ID. The BFF owns the encrypted upload and verifies TPIN. Core creates a pending account and uses the slip ID to replay the same submission. To approve or deny it in the simulator, post `{ agentId, decision, remarks? }` to `/_sim/settlement/accounts/{id}/decision`. Only active accounts with a reached `payoutAllowedAt` can receive a payout.

The directory starts at `GET /v1/settlement/banks`. Using the returned IDs, append `/{bankId}/states`, then `/{stateId}/districts`, then `/{districtId}/branches`. Branch entries include IFSC. Direct IFSC lookup still uses `GET /v1/dmt/ifsc/{ifsc}`.

## Wallet credit

The BFF sends `PATCH /v1/credit/requests/{id}` with `{ agentId, clientRef, depositDate, utr }` and a matching `Idempotency-Key` header. The edit UUID is distinct from the original transaction reference. Core serializes the edit with credit decisions, records the previous and replacement reconciliation data and returns 204. A retry with the same key and payload returns 204 even if the request has since been decided.

The BFF owns branch name, branch code, remarks, slip and the agent's edit audit. It verifies TPIN locally. The existing Core decision endpoint receives the agent's cancellation remarks as `note`. The amount, deposit account and payment mode stay fixed across edits.
