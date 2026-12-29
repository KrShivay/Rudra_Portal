# Core v1 contract for Java implementers

## Purpose and scope

Core is the ledger of record for agent wallets. The BFF never holds balances: it reads
wallets and statements from Core and submits transactions to Core. V1 defines the wallet,
balance, statement, transaction model, change feed and wallet funding through credit
requests, recharge, BBPS, BC (money transfer), settlement, AePS, agent refunds and
agent commission reporting, device booking, agent KYC, FOS sub-agents and UPI QR cash
withdrawal, card payments, insurance renewals, LIC premiums, cash collection, network transfers,
back-office KYC reviews and profile corrections, agent onboarding, and registration. The current version is `1.0.0-draft.53`.
The [generated OpenAPI](../contracts/core-api/openapi.json) describes the HTTP
operations; the [schemas](../bff/src/core/contract/schemas.ts) are the source of truth.

## Transport and conventions

Production uses JSON over HTTPS with mutual TLS on a private network. Core must validate
the BFF client certificate, and the BFF verifies Core's server certificate. The teams will
agree on certificate issuance and rotation. Core authenticates admin-api via mTLS for KYC
review operations. Local and test deployments can use HTTP with
the simulator. Every request carries `X-Request-ID`, echoed
in `problem.requestId`; propagate `traceparent` when supplied. Create also requires an
`Idempotency-Key` UUID equal to the body's `clientRef`. Avoid logging transaction details.

Amounts are integer paise, currency is INR, and timestamps are ISO 8601 UTC with `Z`.
Core IDs are opaque strings of at most 64 characters; `clientRef` and `agentId` are UUIDs.
The BFF generates `clientRef`. Pagination cursors are opaque strings up to 200 characters.
Statement pages default to 50 entries, maximum 100; the `from`/`to` window is at most
93 days. Change pages default to 100, maximum 500.
A `POST /v1/transactions` amount must be positive and no greater than 100,000,000 paise, with two
exceptions. AePS balance and mini statement use zero. A settlement payout can exceed
the cap by up to the fee and GST from its quote. Service and agent limits are separate
business rules. Money must fit JavaScript's safe integer range.

API values are English. Send codes for enumerated choices, Latin-script free text and
English geocoding. Localized labels and hints belong in the client UI.

## Changelog

- `1.0.0-draft.53` adds optional opaque `assistedByRef` to `OnboardingCreateRekyc` (`POST /v1/onboarding/applications/rekyc`): when supplied (e.g. a new/remapped employee helping a correction), Core stores the new ref; when omitted, Core preserves the source application's `assistedByRef`.
- `1.0.0-draft.52` adds optional opaque `assistedByRef` (UUID created by the BFF, not an employee ID) to `OnboardingCreate`, stored and returned on `OnboardingApplication` (`nullable`, immutable after creation) and `KycReviewDetail` (`optional`). Core receives no employee name, code, mobile or lead ID.

- `1.0.0-draft.51` adds PG-scoped credit-card biller listing (`GET /v1/agents/{agentId}/pg/billers`), PG credit-card bill fetch (`POST /v1/agents/{agentId}/pg/bills/fetch`) returning only `fetchRef` and `expiresAt` (keeping the bill snapshot server-side without storing card last-4 and mobile together in clear), and optional `billerId` + `fetchRef` on `sendPgCustomerOtp` (`purpose: "payment"`) and `createPgSession` (`method: "card"`).
- `1.0.0-draft.50` adds optional `previousDecision` on unchanged entries in `changes.documents` and `changes.previousField` (the field named by the source review's case rejection) (`GET /v1/kyc/reviews/{reviewId}`), requires a rejected document or `field` on `POST /v1/kyc/reviews/{reviewId}/decision` rejections, protects `OTHER` from retirement (`KYC_REASON_PROTECTED`), and adds specific 422 error codes (`KYC_REASON_UNKNOWN`, `KYC_REASON_RETIRED`, `KYC_REASON_SCOPE_INVALID`) for invalid decision reasons.
- `1.0.0-draft.49` adds an optional `changes` diff block (`sourceReviewId`, `documents` with `added | replaced | unchanged`, `removedDocumentTypes`, and changed `fields` paths without values) on `GET /v1/kyc/reviews/{reviewId}` for onboarding resubmissions, re-KYC, and staff profile corrections.
- `1.0.0-draft.48` adds per-document rejection remarks, Core-resolved EN/HI reason labels on decisions and documents, and an editable, versioned KYC review reason catalogue (`POST /v1/kyc/reasons`, `PUT /v1/kyc/reasons/{code}`, `retire`, `restore`) with open reason codes.
- `1.0.0-draft.46` adds server-driven registration and allowlisted redirects.
- `1.0.0-draft.45` adds optional device-location metadata on agent writes.
- `1.0.0-draft.44` adds device subscription status and distributor dispatch to active sub-agents.

- `1.0.0-draft.43` adds CMS employee lookup and employee OTP cash pickup authorization, settlement, and history.
- `1.0.0-draft.42` adds direct-member network reversals, available member balances and separate, versioned reversal consent.
- `1.0.0-draft.41` sets the DMT transfer minimum to ₹100: `POST /v1/dmt/quote` with `kind: transfer` requires `amount` ≥ 10,000 paise (owner, 18 Dec 2026; was any positive amount).
- `1.0.0-draft.40` adds an optional `context` (`counterpartyId`, `remainingPaise`) to the `pull` action of the PG Inter FT report, so the portal no longer reads display columns (question 100).

- `1.0.0-draft.39` adds DMT split quotes, chunk outcomes, registration configuration and banks. It adds AePS Cash Deposit, configurable amounts and intent proofs, plus merchant Dynamic QR alongside QR cash withdrawal. See [Money parity](core-handover/money-parity.md).

- `1.0.0-draft.38` adds `address.city`, `business.areaType` (`urban` | `rural`), `bank.accountType` (`savings` | `current`), optional document `subtype`, and the three legacy onboarding document types (`aadhaar_photo`, `business_goods_photo`, `employee_photo_with_owner`). See [Onboarding parity](core-handover/onboarding-parity.md).
- `1.0.0-draft.37` adds PG sender/vendor IMPS, Intra FT, Inter FT, hosted wallet top-ups, and the PG wallet destination for bank credit requests. See [PG transfers](core-handover/pg-transfers.md).
- `1.0.0-draft.36` adds PG Settle Now customer onboarding and payment OTP, IFSC lookup and penny-drop accounts, destination details, category limits and scheme MDR, Settle Later PG wallet and bank settlement, success-only stats, and a server-driven report catalogue, data and CSV. See [PG parity implementation](core-handover/pg-parity.md).

- `1.0.0-draft.35` adds Recharge OTT subscription (`ott` kind, `listOttPlans`), DTH subscriber lookup (`getDthCustomerInfo`), operator `minAmountPaise`/`maxAmountPaise` limits, BBPS agent consent (`getBbpsConsent`, `submitBbpsConsent`), BBPS complaints (`listBbpsComplaintReasons`, `raiseBbpsComplaint`, `listBbpsComplaints`), BBPS parameter `options`, and Insurance renewal partner config & redirect (`listInsurancePartners`, `getInsuranceRenewalRedirect`, `partner` and `vehicleNumber` on renewal items).
- `1.0.0-draft.34` restricts report, history, statement and ledger reads to successful transactions only (removing `status` filters on `listPgPayments`, `listLicPayments`, `listCmsPayments`, and `listUpiCollections`); pending and unknown outcomes are visible only through transaction status reads and callbacks during the payment flow.
- `1.0.0-draft.33` adds manual settlement accounts, quick-add name checks, the settlement IFSC directory and idempotent edits to pending credit requests.

- `1.0.0-draft.32` adds `by-client-ref/{clientRef}` lookup endpoints for CMS (`GET /v1/agents/{agentId}/cms/payments/by-client-ref/{clientRef}`), LIC (`GET /v1/agents/{agentId}/insurance/lic/payments/by-client-ref/{clientRef}`), PG (`GET /v1/agents/{agentId}/pg/payments/by-client-ref/{clientRef}`), and Network (`GET /v1/agents/{agentId}/network/transfers/by-client-ref/{clientRef}`) so the BFF reconciler can resolve `OUTCOME_UNKNOWN` timeouts without re-submitting mutations.
- `1.0.0-draft.31` aligns the generated OpenAPI security scheme to `mutualTLS` (mTLS), widens `cms`/`insurance`/`network` failure `reason` to accept any documented Core failure reason code (bounded string), and adds optional `availableAt` to RFC 9457 `Problem` bodies for `409 ACCOUNT_NOT_READY`.
- `1.0.0-draft.30` adds a BBPS quote for the convenience fee, total debit and payer requirements, and optional masked card metadata on bill fetch. See the [draft.30 handover note](core-handover/bbps-draft-30.md).
- `1.0.0-draft.29` adds optional `captureContext` to the shared onboarding and re-KYC
  submit endpoint and to KYC review detail. The idempotency fingerprint excludes
  `captureContext`, and replays keep the first request's context.
- `1.0.0-draft.28` adds address `entryMode` and the corresponding review
  `addressEntryMode`.

## Transaction model

| Field                       | Meaning                                                              |
| --------------------------- | -------------------------------------------------------------------- |
| `id`                        | Core transaction ID.                                                 |
| `clientRef`                 | BFF UUID used for idempotency and lookup.                            |
| `agentId`                   | Wallet owner's UUID.                                                 |
| `service`                   | `recharge`, `bbps`, `bc`, `settlement`, `aeps` or `credit`.          |
| `amount`                    | Positive integer paise, or zero for AePS balance and mini statement. |
| `state`                     | Current state, as shown below.                                       |
| `reason`                    | Nullable `{code, message}` explaining the business outcome.          |
| `partnerRef`                | Nullable partner reference, at most 64 characters.                   |
| `result`                    | Nullable service-specific outcome object.                            |
| `createdAt`, `updatedAt`    | Creation and latest update timestamps.                               |
| `completedAt`, `reversedAt` | Nullable completion and reversal timestamps.                         |

```text
pending -> success -> reversed
        -> failed
```

`failed` and `reversed` are final for all services. For debit services, a reversal changes the original transaction to
`reversed` and posts a compensating ledger credit; it is not a separate transaction.
`balance` is the posted ledger balance, `held` is funds reserved for pending debits, and
`available = balance - held`. A pending debit holds funds until its outcome is known.

| Reason code            | When it applies                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `INSUFFICIENT_BALANCE` | Available funds cannot cover the debit.                                                                 |
| `LIMIT_EXCEEDED`       | A transaction or daily business limit is exceeded.                                                      |
| `PARTNER_DECLINED`     | The partner declines the request.                                                                       |
| `PARTNER_TIMEOUT`      | The partner did not respond in time and Core decides the outcome.                                       |
| `PARTNER_REVERSED`     | A previously successful partner transaction is reversed.                                                |
| `DEADLINE_EXCEEDED`    | Core received create too late to start it.                                                              |
| `UTR_NOT_FOUND`        | The reviewer could not find the deposit reference.                                                      |
| `AMOUNT_MISMATCH`      | The deposit amount differs from the credit request amount.                                              |
| `DUPLICATE_UTR`        | A pending or successful request already uses the account and UTR, or the reviewer rejected a duplicate. |
| `CANCELLED`            | The agent cancelled a pending credit request.                                                           |

## Create, idempotency and deadlines

The idempotency key equals `clientRef`, is globally scoped and bound to `agentId`. The
same key and identical body returns HTTP 200 with the **current** transaction, including
any later state changes, not a stale response. The same key with a different body returns
409 `IDEMPOTENCY_CONFLICT`. Concurrent duplicates must produce exactly one transaction.
Retain lookup by `clientRef` for the life of the transaction.

Core must not start a transaction after `deadline`: neither hold funds nor contact a
partner. A create received after its deadline returns a `failed` transaction with
`DEADLINE_EXCEEDED`. This rule lets the BFF safely fail a transaction it never saw
acknowledged. If the create response times out or its outcome is otherwise unknown, the
BFF keeps its transaction pending and calls GET by client reference. A 404 after the
deadline means the transaction was never started; enforce that guarantee even under
concurrent requests and clock skew.

Insufficient balance, limits and partner declines are business outcomes: create a
`failed` transaction and return 201 for a new request, not an HTTP error. HTTP 4xx is for
malformed requests, conflicting keys or unknown wallets. A 503 with `Retry-After` means
nothing was created; never return that response after creating a transaction.

## Credit requests

Create a wallet funding request using `POST /v1/transactions` with service `credit`.
It uses the same idempotency key, deadline and lookup by `clientRef` as other
transactions. A new request starts `pending` with no balance check or hold. An expired
deadline creates a `failed` request with `DEADLINE_EXCEEDED`.

Credit `details` accepts an optional `wallet: "pg"` to post an approval to the PG wallet.
Omit it for the main wallet. `accountRef` identifies the company bank account
and contains 1–64 letters, digits, underscores or hyphens. `mode` is `neft`, `rtgs`,
`imps` or `cash`. `utr` contains 6–22 ASCII letters or digits and is required for
bank transfers. A cash deposit may omit it or send `null`. `depositDate` is a
calendar date in `YYYY-MM-DD` format.

For a non-null UTR, Core checks for a pending or successful request with the same
`accountRef` and `utr`. A duplicate is recorded as `failed` with `DUPLICATE_UTR`
and HTTP 201. Rejecting or cancelling a pending request releases the reference for
reuse. Cash requests with a null UTR always pass the duplicate check.

The BFF verifies TPIN and enforces the configurable deposit date window in IST before
creating or editing a request. Branch name, branch code, remarks and the deposit slip
are BFF-owned. Core owns UTR and deposit date used for reconciliation.

`PATCH /v1/credit/requests/{id}` (`updateCreditRequest`) takes
`{ agentId, clientRef, depositDate, utr }` and requires `Idempotency-Key` equal to the
edit's `clientRef` (a UUID). It returns 204 and never changes the amount, company account,
mode or ledger. Apply only while the request is pending and belongs to the agent. Validate
UTR against the same account and states as on create, excluding the edited request. Return
409 `DUPLICATE_UTR` on a conflict without altering the request. Serialize edits with
decisions and retain their history. Replay an applied edit with 204 even after a decision,
and reject a reused edit key with a different payload or target as `IDEMPOTENCY_CONFLICT`.

`POST /v1/transactions/{id}/decision` accepts `decision`, a `decidedBy` UUID and an
optional `note` of up to 200 characters. A pending request accepts the following decisions.

| Decision  | Result                                                                                             |
| --------- | -------------------------------------------------------------------------------------------------- |
| `approve` | `success`, with the UTR as `partnerRef` for bank transfers and `null` for cash.                    |
| `reject`  | `failed`, with the required `reasonCode` of `UTR_NOT_FOUND`, `AMOUNT_MISMATCH` or `DUPLICATE_UTR`. |
| `cancel`  | `failed` with `CANCELLED`. The agent may cancel a pending request.                                 |

Only reject accepts `reasonCode`. Each decision sets `completedAt` and writes a change
feed entry. Approval posts exactly one wallet ledger credit and updates the wallet
balance atomically with the decision. The main-wallet statement entry references the
Core transaction ID and uses the narration “Wallet credit request”. PG credits use the
PG wallet ledger and appear in the PG Credit Request Report after approval.
Concurrent approvals post one credit in total.

Repeating a decision with the same resulting state and reason returns HTTP 200 with
the current transaction. A different decision returns 409 `ALREADY_DECIDED`. Credit
success is final in v1. A separate adjustment corrects a mistaken approval. The
adjustment workflow is outside this contract.

For reconciliation, call `GET /v1/transactions` with a `service` (use `credit` for
wallet funding), `updatedFrom` and `updatedTo`. Set an inclusive UTC window of up to
31 days. The response includes transactions ordered by `updatedAt`, then `id`,
ascending. The page size defaults to 100 and accepts 1–500. Pass a non-null
`nextCursor` as `cursor` with the same service and window to continue.

## Recharge

Send `service: "recharge"` to `POST /v1/transactions` for prepaid mobile, postpaid mobile,
DTH or OTT subscription. Recharge is a wallet debit and uses the standard idempotency, deadline, pending
and reversal rules. It has no commission in this release.

The strict `details` object contains:

| Field          | Rule                                                                                   |
| -------------- | -------------------------------------------------------------------------------------- |
| `kind`         | `prepaid`, `postpaid`, `dth` or `ott`                                                  |
| `operatorCode` | 2–16 uppercase letters, digits or underscores                                          |
| `circleCode`   | 2–8 uppercase letters, digits or underscores. Required for prepaid, optional otherwise |
| `number`       | 10 digits starting with 6–9 for mobile/OTT. 6–16 ASCII letters or digits for DTH       |
| `email`        | Required for OTT (valid email up to 100 characters)                                    |
| `planId`       | Optional prepaid plan identifier, or required OTT plan identifier, up to 32 characters |

On success, `result` contains `operatorRef` of at most 64 characters, and `partnerRef`
contains the same value. Catalogue amounts are in paise. For prepaid and OTT, the web portal
selects from plans; when a plan ID is supplied and its amount does not match, Core returns a
failed transaction with `PARTNER_DECLINED`.

| Read operation                                   | Successful response                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| `GET /v1/recharge/operators?kind`                | `{ items: [{ code, name, kind, minAmountPaise?, maxAmountPaise? }] }`            |
| `GET /v1/recharge/circles`                       | `{ items: [{ code, name }] }`                                                    |
| `GET /v1/recharge/lookup?number`                 | `{ operatorCode, circleCode }`; unknown numbers return 404 `NOT_FOUND`           |
| `GET /v1/recharge/plans?operatorCode&circleCode` | `{ items: [{ id, category, amount, validity, description }], version }`          |
| `GET /v1/recharge/ott/plans?operatorCode`        | `{ items: [{ id, category, amount, validity, description }], version }`          |
| `POST /v1/recharge/dth/customer-info`            | `{ operatorCode, number, customerName, balance, nextDueDate, planName, status }` |

Plan category is an extensible string, such as `unlimited`, `data`, `talktime` or
`topup`. Validity is at most 32 characters and description at most 200. The BFF caches
operators and circles for 24 hours and plans for one hour, and can serve stale data when
Core fails. Lookup is uncached. Omit the subscriber number and query string from request logs.

## BBPS

Send `service: "bbps"` to `POST /v1/transactions`. BBPS is a wallet debit with the
standard idempotency, deadline, pending and reversal rules. Draft `1.0.0-draft.35` adds
agent consent gating, parameter `options` dropdowns, and BBPS complaint raising/tracking.

| Operation                                   | Successful response                                                                                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/bbps/categories`                   | `{ items: [{ code, name }] }`                                                                                                                      |
| `GET /v1/bbps/billers?category&q&cursor`    | `{ items: [{ id, name, category, fetchRequired, amountRule, params }], nextCursor }`                                                               |
| `POST /v1/bbps/bills/fetch`                 | `{ fetchRef, customerName?, billNumber?, billDate?, dueDate?, amount, minAmount?, maxAmount?, card?, expiresAt }`                                  |
| `POST /v1/bbps/payments/quote`              | `{ quoteRef, billAmount, fee, total, payerRequired, expiresAt }`                                                                                   |
| `GET /v1/agents/{agentId}/bbps/consent`     | `{ status: "accepted"                                                                                                                              | "pending", message, acceptedAt }` |
| `POST /v1/agents/{agentId}/bbps/consent`    | `{ status: "accepted", message, acceptedAt }` (body `{ accepted: true }`)                                                                          |
| `GET /v1/bbps/complaints/reasons`           | `{ items: [{ code, label }] }`                                                                                                                     |
| `POST /v1/agents/{agentId}/bbps/complaints` | `201` complaint record `{ id, complaintRef, transactionId, disposition, dispositionLabel, description, status, resolution, createdAt, updatedAt }` |
| `GET /v1/agents/{agentId}/bbps/complaints`  | `{ items: [...], nextCursor }` (optional `status`, `search`, `cursor`, `limit`)                                                                    |

The biller filters are optional. Matching by `q` is case-insensitive across name and ID.
An exact ID match must appear on the first page so the BFF can resolve a selected biller
by ID. Pass the opaque `nextCursor` with the same filters. The final page returns null.
Each biller parameter declares `{ name, label, regex, required, maxLength, options? }`. The regex
uses ECMAScript syntax with Unicode enabled and must match the entire value. Parameters
are sent as a record of strings by name. Reject undeclared parameters.

The fetch body is `{ billerId, params }`. Fetch is a read without an idempotency key.
Return 404 `BILL_NOT_FOUND` when no bill is found and 422 `VALIDATION_ERROR` for an
invalid biller or account. The returned `fetchRef` is an opaque reference of up to 64
characters bound to the biller and account parameters. Amounts are in paise. Bill dates
use `YYYY-MM-DD` and `expiresAt` is an ISO 8601 UTC timestamp. The BFF rate-limits
fetches by agent, stores each valid quote by agent and fetch reference until expiry,
and caches catalogue reads for 24 hours with stale fallback for up to seven more days.

On card billers, bill fetch can include `card: { last4, network }`. Core resolves
biller-specific enrichment as part of fetch. The public catalogue supplies an account
reference the agent can safely enter and display. Keep full card numbers and any
partner-only customer email out of portal and BFF payloads.

The quote body is `{ agentId, billerId, params, fetchRef?, billAmount }`. The BFF
supplies the authenticated agent ID and validates the amount rule. Core applies the
rule independently and sets the fee and payer requirement for the biller and amount.
The quote binds the agent, biller, parameters, optional fetch reference and total
debit. Its expiry must be no later than the expiry of the fetched bill, when present.
Quote all payments, including quick pay and zero-fee payments.

| Amount rule | Allowed payment                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `exact`     | The fetched bill amount only.                                                                                                  |
| `partial`   | A positive amount up to the fetched bill amount, within any supplied bounds.                                                   |
| `any`       | Any positive amount within any supplied bounds and applicable service limits. Quick-pay billers use this rule without a fetch. |

New BBPS transactions require `details.quoteRef` alongside the same `billerId`,
`params`, and `fetchRef` when present. Set transaction `amount` to the quote's `total`.
When `payerRequired` is true, include `payer` with `mobile`, `name`, `dob`, `gender`,
`address: { line1, pinCode, postOffice }`, `documentType` and `documentNumber`. Use
the postal directory for the pincode and post office. Omit the payer when it is not
required. Core rejects a new transaction with a mismatched or expired quote as
`PARTNER_DECLINED` before debiting the wallet. For an idempotent replay, return the
original outcome before applying expiry or payer rules. Hold, post and reverse the
entire quoted debit.

A new success returns `result: { bbpsRef, approvalRef?, billAmount, fee }`.
Set `partnerRef` to `bbpsRef`. Historical results may omit the amount breakdown.
The BFF receipt stores the breakdown, masked card metadata and at most the masked
payer document. Full payer details pass to Core for the payment and stay out of
receipt, report, audit and log payloads.

The simulator uses fictional billers. A valid account reference ending in `0000`
returns 404 and a reference ending in `9999` returns an expired fetch. Other valid
references yield a five-minute fetch. Quotes expire after five minutes or at
the fetch expiry, whichever comes first. Fees and payer requirements are simulator
fixtures detailed in the draft.30 note.

## BC / money transfer

Core owns senders (the agent's customers) and beneficiaries. The BFF seals full account
numbers for receipts and reports. These operations were introduced in `1.0.0-draft.8`.

| Operation                                                                                                                | Successful response                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/dmt/senders/{mobile}`                                                                                           | `{ mobile, name, status: otp_pending\|active, kyc: none\|verified, aadhaarMasked\|null, limits: { monthly, used, available } }`; unknown sender 404 `SENDER_NOT_FOUND` |
| `POST /v1/dmt/senders` `{ agentId, mobile, name }`                                                                       | 201 `{ otpRef }`; Core sends an OTP to the customer. An active sender returns 409 `SENDER_EXISTS`; a pending one gets a new OTP                                        |
| `POST /v1/dmt/senders/{mobile}/verify` `{ otpRef, otp }`                                                                 | the sender, now `active`                                                                                                                                               |
| `POST /v1/dmt/senders/{mobile}/kyc/otp` `{ aadhaar, consent: true }`                                                     | `{ kycRef }`; Core triggers the Aadhaar OTP                                                                                                                            |
| `POST /v1/dmt/senders/{mobile}/kyc/otp/verify` `{ kycRef, otp }`                                                         | the sender with `kyc: verified`                                                                                                                                        |
| `POST /v1/dmt/senders/{mobile}/kyc/biometric` `{ aadhaar, consent: true, pidData, deviceInfo: { dpId, rdsId, mi, dc } }` | the sender with `kyc: verified`                                                                                                                                        |
| `GET /v1/dmt/senders/{mobile}/beneficiaries`                                                                             | `{ items: [{ id, name, bankName, ifsc, accountMasked, verified, verifiedName\|null }] }`                                                                               |
| `POST /v1/dmt/senders/{mobile}/beneficiaries` `{ name, accountNumber, ifsc, verificationRef? }`                          | 201 beneficiary. A valid reference creates or upgrades a beneficiary as verified under the bank's name. A duplicate returns 409 `BENEFICIARY_EXISTS` unless upgraded.  |
| `DELETE /v1/dmt/beneficiaries/{id}`                                                                                      | 204 without a body; unknown ID 404 `BENEFICIARY_NOT_FOUND`                                                                                                             |
| `GET /v1/dmt/ifsc/{ifsc}`                                                                                                | `{ ifsc, bank, branch }`; unknown IFSC 404 `NOT_FOUND`                                                                                                                 |
| `POST /v1/dmt/quote`                                                                                                     | `{ quoteRef, amount, fee, total, expiresAt }`                                                                                                                          |

Sender, KYC, beneficiary and quote calls need an `active` sender, otherwise 409
`SENDER_NOT_ACTIVE`. Only the sender lookup, the sender OTP verification and the
beneficiary list work on a pending sender. A wrong or expired OTP returns 422 `OTP_INVALID`
(the same code for an unknown `otpRef` or `kycRef`); a rejected biometric returns 422
`KYC_FAILED`. `mobile` is 10 digits starting with 6-9. `aadhaar` is 12 digits with a valid
Verhoeff check digit and `consent` must be `true`, otherwise 422 `VALIDATION_ERROR`.
`pidData` is a string of at most 20,000 characters (the encrypted PID block from the
RD-service device). All amounts are paise.

**Aadhaar and PID rules.** The Aadhaar number and PID data are passed through to Core
over the private network only. The BFF and the portal never log them (request bodies,
errors and traces included), never persist them and never put them in a URL. Core
returns only the masked form `XXXXXXXX1234` and must not echo the full number or PID
data in any response, error or log. Consent is captured by the agent per request.

**Money.** Send `service: "bc"` to `POST /v1/transactions`. It is a wallet debit with the
standard idempotency, deadline, pending and reversal rules. The strict `details` object
has a `kind`:

| `kind`                | Fields                                                                 | Transaction `amount`                               | `result`                                     |
| --------------------- | ---------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------- |
| `verify` (penny drop) | `senderMobile`, `beneficiaryId`                                        | the verification fee (`total` of a `verify` quote) | `{ bankRef, verifiedName }`                  |
| `verify` (before add) | `senderMobile`, `account: { accountNumber, ifsc, name }`               | the verification fee (`total` of a `verify` quote) | `{ bankRef, verifiedName, verificationRef }` |
| `transfer`            | `senderMobile`, `beneficiaryId`, `mode` (`imps` or `neft`), `quoteRef` | the quote `total` (transfer amount plus fee)       | `{ bankRef, utr }` (`utr` optional)          |

`partnerRef` equals `bankRef`. A verification uses exactly one of `beneficiaryId` or
`account`. Success by ID marks the saved beneficiary verified with `verifiedName`.
Success by account returns an opaque `verificationRef` of up to 64 characters without
adding or changing a beneficiary. The reference is valid for 30 minutes from success,
for one successful add or upgrade with the same sender mobile, full account number and
IFSC. Core consumes it atomically with the add or upgrade. A valid reference saves both
`name` and `verifiedName` as the bank's returned name. A repeat against an already verified
account with a fresh valid reference returns 409 `BENEFICIARY_EXISTS`. An unknown, expired,
used or mismatched reference returns 422 `VERIFICATION_INVALID`. Failed and pending
verifications return no reference. An add without a reference immediately saves a new
beneficiary as unverified.

The BFF gets the customer fee from `POST /v1/dmt/quote`
(`{ senderMobile, kind: verify }` or `{ senderMobile, kind: transfer, amount, mode }`) and
shows it before the TPIN. `amount` is the transfer amount (0 for `verify`), `total = amount + fee`,
and `expiresAt` is five minutes away. A `verify` quote is informational: `verify` details carry
no `quoteRef`, and Core accepts the current verification fee as the amount.
An optional `split` lists the principal and fee of each chunk in order. Core uses
the stored quote to create the batch under the original `clientRef`. See the
[money parity handover](core-handover/money-parity.md) for chunk results,
idempotency and partial success. The customer quote excludes agent commission. The agent's own plan and earnings
are available through the commission reads below.

Create returns 422 `QUOTE_INVALID` and creates nothing when the amount of a `verify` is not
the verification fee, or when a transfer `quoteRef` is unknown, expired, already used,
belongs to another sender, has another `mode`, or its `total` differs from the
transaction `amount`. Unknown sender or beneficiary return 404 `SENDER_NOT_FOUND` or
`BENEFICIARY_NOT_FOUND`, and an inactive sender 409 `SENDER_NOT_ACTIVE`. Exceeding the
sender's monthly limit is a business outcome: a `failed` transaction with `LIMIT_EXCEEDED`
and HTTP 201. Reversed and failed transfers do not count towards `used`.

The simulator uses these fictional rules; Java decides the real ones:

- OTPs: `123456` succeeds, any other value is `OTP_INVALID`. Aadhaar OTPs behave the same.
- Biometric: succeeds when `pidData` contains `qScore` of 40 or more, otherwise `KYC_FAILED`.
- Monthly limit (IST calendar month): Rs 25,000 without KYC, Rs 2,00,000 with KYC.
- Fee: Rs 3 for a verification; for a transfer Rs 10 plus 1% of the amount, at least Rs 10
  and at most Rs 50. Verification by ID returns the beneficiary name in upper case.
- Verification by account returns `ASHA FICTIONAL` for accounts ending in `42`, and
  `RAVI FICTIONAL` otherwise. The endings `11`, `12`, and `13` trigger pending then
  success, pending then failure, and immediate failure respectively. Explicit simulator
  scenario rules still take precedence.
- IFSC table: `FICT0000001`, `FICT0000002` (Fictional Bank), `SAMP0000001`, `DEMO0000001`.
- Debit outcomes follow the standard scenarios, but amount triggers use the transfer
  amount (without fee), so a transfer of Rs 100.11 is pending then success.
- The simulator stores only the masked Aadhaar and a random OTP/KYC reference.

## Settlement

Settlement debits an agent's wallet to pay the agent's own bank account. Core owns the
accounts. All account operations are scoped to `agentId`. The BFF seals full account numbers
for receipts and reports. Keep full account numbers out of responses, logs and traces.

| Operation                                                                            | Successful response                                                         |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `GET /v1/settlement/accounts?agentId=`                                               | `{ items }` with current accounts and accounts deleted in the last 90 days. |
| `POST /v1/settlement/accounts/check`                                                 | `{ otpFlag, verifiedName }` for the bound penny-drop reference.             |
| `POST /v1/settlement/accounts`                                                       | 201 with the active account.                                                |
| `POST /v1/settlement/accounts/manual`                                                | 201 with an account pending review.                                         |
| `DELETE /v1/settlement/accounts/{id}?agentId=`                                       | 204, including repeat deletes.                                              |
| `GET /v1/settlement/banks`                                                           | Directory entries `{ id, name }` in `{ items }`.                            |
| `GET /v1/settlement/banks/{bankId}/states`                                           | States for that bank.                                                       |
| `GET /v1/settlement/banks/{bankId}/states/{stateId}/districts`                       | Districts for that bank and state.                                          |
| `GET /v1/settlement/banks/{bankId}/states/{stateId}/districts/{districtId}/branches` | Branches with `ifsc` for that selection.                                    |
| `POST /v1/settlement/quote`                                                          | `{ quoteRef, amount, fee, gst, total, expiresAt }`.                         |
| `GET /v1/dmt/ifsc/{ifsc}`                                                            | Existing lookup. An unknown IFSC returns 404 `NOT_FOUND`.                   |

Accounts have `active`, `pending`, `denied` or `deleted` status and optional decision
remarks. Only active accounts can receive payouts. A pending manual account has null
`payoutAllowedAt` until approval. Approval uses the configured wait after approval.
Quick add uses the configured wait after creation. The default is 24 hours and zero
enables immediate payouts. The BFF exposes `payoutWaitHours` in its account limits.

Check and quick add take `agentId`, `accountNumber`, `ifsc`, `verificationRef` and the
agent-entered `holderName`. Account numbers contain 6–25 ASCII letters or digits and are
canonicalized to uppercase by the BFF. IFSC uses the DMT format. The verification must
belong to that agent, account number and IFSC. It expires 30 minutes after a successful
penny drop. Names are compared case-insensitively after removing spaces, periods and
slashes. A match yields `otpFlag: 0`. A mismatch yields `otpFlag: 1`. The BFF prompts the agent to send an SMS OTP to the
registered mobile and verifies the code before attesting `otpVerified: true`
on quick add. Core validates the attestation for mismatches, consumes the verification
atomically and stores the bank's verified name. Quick-add retries can recover the account
for the same reference and account details while the reference is valid.

Manual add takes `{ agentId, accountNumber, ifsc, holderName, bankName, slipId }`.
The BFF stores and owns the uploaded slip. Core uses the opaque slip ID as the retry key
and verifies the selected bank agrees with the IFSC. Pending and active accounts both
count toward the three-account limit and block duplicates for the same number and IFSC.
A denial or deletion releases the slot. An account belonging to another agent returns
404 `ACCOUNT_NOT_FOUND` on delete, payout quote and payout create.

Quote accepts a strict `{ agentId, kind: "verify" }` or
`{ agentId, kind: "payout", accountId, amount, mode }`. A quote lasts five minutes.
`amount` is the transfer amount (zero for verification) and `total = amount + fee + gst`
in paise. Modes are `imps` and `neft`. A non-active account or an account still in its
cooldown returns 409 `ACCOUNT_NOT_READY` on quote and create. Payout is at least 10,000
paise, with a maximum of 50,000,000 for IMPS and 100,000,000 for NEFT. A transfer amount
outside these limits returns 422 `AMOUNT_OUT_OF_RANGE`.

Send `service: "settlement"` to `POST /v1/transactions` with strict `details`. Both
operations debit the agent's wallet under the standard idempotency and deadline rules.

| `kind`   | Other details fields               | Transaction `amount`              | Successful `result`                          |
| -------- | ---------------------------------- | --------------------------------- | -------------------------------------------- |
| `verify` | `account: { accountNumber, ifsc }` | Current verification fee plus GST | `{ bankRef, verifiedName, verificationRef }` |
| `payout` | `accountId`, `mode`, `quoteRef`    | Quote `total`                     | `{ bankRef, utr? }`                          |

`partnerRef` equals `bankRef`. Pending and failed verifications provide no reference.
A verification quote is informational and verification details carry no `quoteRef`.
Create returns 422 `QUOTE_INVALID` without creating a transaction when the verification
amount differs from the current fee plus GST, or the payout quote is unknown, expired,
used, or mismatches the agent, account, mode or total. A payout create consumes the quote
even if the payout fails as a business outcome. Replaying the same create with the same
`clientRef` returns the current transaction with HTTP 200.

The daily payout limit is 100,000,000 paise per agent per IST calendar day. Core counts
the transfer amounts of pending and successful payouts before fee and GST. A payout that
would exceed the daily limit returns HTTP 201 with state `failed` and reason
`LIMIT_EXCEEDED`. Failed and reversed payouts release their share of the limit.

The simulator charges 300 paise for verification or NEFT. IMPS costs 600 paise up to and
including 2,500,000 paise, and 1,000 paise above that. GST is 18% of the fee, rounded to
the nearest paisa. Verifying an account ending in `0000` returns a failed transaction with
`PARTNER_DECLINED`. Other accounts return deterministic fictional names. Payout amount
triggers use the transfer amount before charges. The `/_sim/settlement/accounts/backdate`
and `/_sim/settlement/accounts/reset` controls take `{ agentIds }`. Backdate makes active
accounts eligible for payout. Reset clears accounts, quotes and verification references for
those agents and preserves their transaction history. The simulator also accepts
`POST /_sim/settlement/accounts/{id}/decision` with
`{ agentId, decision: "approve" | "deny", remarks? }` for a pending manual account.

## AePS

Draft `1.0.0-draft.6` adds withdrawals, balance enquiries, mini statements and
Aadhaar Pay. Core owns the bank catalogue and the agent's daily biometric authentication.

| Operation                                      | Successful response                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET /v1/aeps/banks`                           | `{ items: [{ iin, name }] }`, with six-digit string IINs                              |
| `POST /v1/aeps/agents/{agentId}/authenticate`  | `{ validUntil }`, the next midnight in IST as an ISO 8601 UTC timestamp               |
| `GET /v1/aeps/agents/{agentId}/authentication` | `{ authenticated: true, validUntil }` or `{ authenticated: false, validUntil: null }` |

The authenticate body is `{ pidData, deviceInfo: { dpId, rdsId, mi, dc } }`. Core
returns 422 `AGENT_AUTH_FAILED` for a rejected agent capture. A new customer transaction
requires the same agent to be authenticated at create time. If authentication is missing
or expired, return 409 `AGENT_AUTH_REQUIRED` without creating a Core transaction.
A previously accepted idempotent request can still be replayed after authentication expires.

Send `service: "aeps"` to `POST /v1/transactions` with a strict `details` object
containing `{ kind, aadhaar, iin, customerMobile, consent: true, pidData, deviceInfo }`.
The customer Aadhaar is 12 digits with a valid Verhoeff check digit. The mobile is 10
digits and the IIN must identify a bank in the Core catalogue. PID data is an encrypted
RD-service payload of at most 20,000 characters. `deviceInfo` has the same four fields
as agent authentication. Use a fresh customer capture and consent for each new transaction.

| Kind             | Amount in paise | Successful wallet effect | Additional result          |
| ---------------- | --------------- | ------------------------ | -------------------------- |
| `withdrawal`     | Positive        | Credit                   | `balance` after withdrawal |
| `balance`        | Exactly 0       | None                     | `balance`                  |
| `mini_statement` | Exactly 0       | None                     | `miniStatement`            |
| `aadhaar_pay`    | Positive        | Credit                   |                            |
| `cash_deposit`   | Positive        | Debit                    | `balance` after deposit    |

Successful results contain `{ rrn, bankName, aadhaarMasked, balance?, miniStatement?, customerName? }`.
Set `partnerRef` to `rrn`. A mini statement contains at most 10
`{ date, narration, direction, amount }` entries with `YYYY-MM-DD` dates,
`credit` or `debit` directions and positive integer paise. Pending credits place
no hold on the wallet. Reversing a posted credit debits the wallet by the same amount.

The Aadhaar and PID rules from BC apply to AePS. Never persist the full Aadhaar or
PID data, including in logs, traces or errors. Idempotency for AePS compares the
agent, service, amount, kind, IIN and customer mobile. Aadhaar and biometric capture
fields are excluded from the stored fingerprint. A new transaction needs a new key.

The BFF caches the catalogue for 24 hours and serves stale data for up to seven more
days when Core fails. It lists the five most recently used distinct banks for the agent
before the remaining banks. AePS transactions use the regular TPIN-protected endpoint.
On Core's `AGENT_AUTH_REQUIRED`, the BFF finalizes its local attempt as failed and
returns the 409 to the caller. Authenticate and use a new idempotency key for the next
attempt. The owning agent's transaction detail exposes `aepsReceipt`. It includes the
sealed customer mobile after decryption and only Core's masked Aadhaar. The result fields
are read from Core, including for enquiries with an amount of zero.

The simulator uses fictional banks, balances and statements. An agent capture with
`qScore` of at least 40 succeeds. Positive amounts follow the standard scenarios.
Zero-amount enquiries succeed unless the request is rejected or its deadline has elapsed.
Draft 39 applies configured bank limits and steps to money amounts. Use explicit
scenario rules to test AePS pending, decline and reversal with aligned amounts.
See the [money parity handover](core-handover/money-parity.md) for AePS intent
proofs and the UPI handoff.
A simulated credit reversal waits for sufficient replacement funds if the original
credit has already been spent or held.

## Change feed

The feed contains every transaction state change in Core commit order, oldest first.
Items contain the latest state of each changed transaction, so one transaction can appear
more than once. The cursor is opaque; pass `nextCursor` as `after` on the next call,
including after an empty page. Deliver at least once; consumers must handle duplicates.
Retain history for at least 7 days. One BFF consumer reads the
feed every few seconds, with a default five-second interval, and stores its cursor.
Reversals reach the BFF through this feed.

### KYC review decisions (draft.22)

`GET /v1/kyc/review-changes?after={cursor}&limit=100` is a separate commit-ordered feed.
It uses the same paging and at-least-once delivery rules as the transaction feed, with
its own opaque cursor. A successful final decision commits its event with the review.
Replaying a decision write with the same idempotency key emits no additional event.

| Field             | Meaning                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `type`            | `kyc_review_decided`.                                                                                            |
| `reviewId`        | Stable identity of the final review and its decision.                                                            |
| `agentId`         | Core agent UUID used for the portal account.                                                                     |
| `applicationId`   | Onboarding application UUID, or null for a review outside the applicant flow.                                    |
| `applicationKind` | `onboarding` for first-time onboarding, `rekyc` for applicant corrections, or null when there is no application. |
| `outcome`         | `approved` or `rejected`.                                                                                        |
| `agentType`       | `agent` or `distributor`.                                                                                        |
| `distributorRef`  | Linked distributor's Core agent UUID, or null.                                                                   |

The BFF fetches the approved review's name and mobile by review ID and provisions
only first-time onboarding approvals. Applicant status reads the Core review outcome
and uses the local account and SMS delivery state to determine sign-in readiness.
Re-KYC and other decisions leave existing portal credentials intact.

## Error model

Errors use RFC 9457 `application/problem+json` with `type`, `title`, integer `status`,
`code`, `detail`, and `requestId`. The operation table defines response statuses.
An optional `reason` is a stable SCREAMING_SNAKE identifier for the check that produced
the error. Use one identifier per check and keep it free of request values or private
data. The BFF logs the Core identifier with the request ID and uses its own catalogue
for the client-facing problem.

| Code                        | HTTP status | Meaning                                                                                 |
| --------------------------- | ----------- | --------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`          | 422         | Request fails validation.                                                               |
| `WALLET_NOT_FOUND`          | 404         | Agent wallet is unknown.                                                                |
| `TRANSACTION_NOT_FOUND`     | 404         | Transaction or client reference is unknown.                                             |
| `BILL_NOT_FOUND`            | 404         | The biller did not return a bill.                                                       |
| `SENDER_NOT_FOUND`          | 404         | No money-transfer sender has this mobile number.                                        |
| `SENDER_EXISTS`             | 409         | An active sender already exists for this mobile number.                                 |
| `SENDER_NOT_ACTIVE`         | 409         | The sender has not completed OTP verification.                                          |
| `BENEFICIARY_NOT_FOUND`     | 404         | The beneficiary is unknown for this sender, or was deleted.                             |
| `BENEFICIARY_EXISTS`        | 409         | The sender already has this account and IFSC as a beneficiary.                          |
| `ACCOUNT_NOT_FOUND`         | 404         | The settlement account is unknown for this agent.                                       |
| `ACCOUNT_NOT_READY`         | 409         | The settlement account is deleted or still in its cooldown (may include `availableAt`). |
| `ACCOUNT_LIMIT`             | 409         | The agent already has three active settlement accounts.                                 |
| `ACCOUNT_EXISTS`            | 409         | The agent already has an active settlement account with this number and IFSC.           |
| `AMOUNT_OUT_OF_RANGE`       | 422         | The settlement transfer amount is outside the selected mode's limits.                   |
| `VERIFICATION_INVALID`      | 422         | The account verification reference is unknown, expired, used or mismatched.             |
| `OTP_INVALID`               | 422         | The OTP is wrong or expired, or its reference is unknown.                               |
| `KYC_FAILED`                | 422         | Aadhaar e-KYC (biometric) did not succeed.                                              |
| `AGENT_AUTH_FAILED`         | 422         | The AePS agent's biometric capture was rejected.                                        |
| `AGENT_AUTH_REQUIRED`       | 409         | The AePS agent must authenticate before starting a transaction.                         |
| `QUOTE_INVALID`             | 422         | The quote or verification fee is unknown, expired, used or mismatched.                  |
| `DEVICE_NOT_FOUND`          | 404         | The device model is not in the catalogue.                                               |
| `DEVICE_UNAVAILABLE`        | 409         | The device model exists but cannot be booked now.                                       |
| `DEVICE_PRICE_CHANGED`      | 409         | The booking total differs from the catalogue total times the quantity.                  |
| `DEVICE_BOOKING_NOT_FOUND`  | 404         | The booking is unknown for this agent.                                                  |
| `KYC_AADHAAR_INVALID`       | 422         | The Aadhaar number was not found at the identity provider.                              |
| `KYC_ALREADY_VERIFIED`      | 409         | The agent's KYC is verified and no re-KYC is due.                                       |
| `KYC_SESSION_NOT_FOUND`     | 404         | The eKYC session is unknown for this agent.                                             |
| `KYC_SESSION_STATE`         | 409         | The call does not fit the session step (for example biometric before OTP).              |
| `KYC_OTP_INVALID`           | 422         | The Aadhaar OTP is wrong.                                                               |
| `KYC_OTP_EXPIRED`           | 422         | The Aadhaar OTP has expired; resend it.                                                 |
| `KYC_OTP_LIMIT`             | 429         | Too many sends or wrong OTPs for this session.                                          |
| `KYC_OTP_COOLDOWN`          | 429         | A resend came before the 30 second cooldown; `Retry-After` gives the wait.              |
| `KYC_BIOMETRIC_MISMATCH`    | 422         | The fingerprint did not match or its quality was too low.                               |
| `KYC_DEVICE_NOT_REGISTERED` | 422         | The biometric device is not registered with the identity provider.                      |
| `KYC_PARTNER_NOT_ALLOWED`   | 403         | The agent does not manage partner KYC.                                                  |
| `KYC_RECORD_NOT_FOUND`      | 404         | No KYC record exists for this agent or partner.                                         |
| `NOT_FOUND`                 | 404         | Resource or route is unknown.                                                           |
| `IDEMPOTENCY_CONFLICT`      | 409         | A key was reused with a different body.                                                 |
| `ALREADY_DECIDED`           | 409         | The credit request has a terminal outcome incompatible with this decision.              |
| `SERVICE_UNAVAILABLE`       | 503         | Nothing was created; retry after the header delay.                                      |
| `INTERNAL_ERROR`            | 500         | Unexpected internal failure; a create outcome may be unknown.                           |

## BFF load and timeouts

The BFF defaults to an 8-second create timeout (`CORE_TIMEOUT_MS`) and 3-second read
timeout (`CORE_READ_TIMEOUT_MS`). It limits concurrent Core calls with a bulkhead
(default 20) and uses a circuit breaker. These are configurable; size Core for the
agreed limits and partner latency. The owner’s initial throughput and concurrency
estimates for P5 are in the project plan.

## Test support

The [contract suite](../bff/spec/core-contract.spec.ts) can run against a Java sandbox:

```sh
cd bff
CORE_CONTRACT_BASE_URL=https://your-java-sandbox command pnpm exec vitest run spec/core-contract.spec.ts
```

Please make the sandbox honour the [amount triggers](../bff/src/core/contract/simulator-control.ts)
by paise part (`amount % 100`): 11 pending then success, 12 pending then failure,
13 failure, 14 reversal, 15 slow response, 16 response timeout after creation, and
17 unavailable without creation. Credit requests ignore amount triggers and scenario
rules. The `/_sim` control API is simulator-only and is not
part of the Java Core API. Seed a suitable wallet in the sandbox using its own setup.
Set `CORE_CONTRACT_RECHARGE_NUMBER` and `CORE_CONTRACT_RECHARGE_OPERATOR` to sandbox
fixtures when they differ from the simulator defaults. The AePS contract test
requires the test agent to start unauthenticated. Set `CORE_CONTRACT_AEPS_AADHAAR`
and `CORE_CONTRACT_AEPS_PID` to the sandbox fixtures where needed.

## Agent refunds and commission

Draft `1.0.0-draft.9` adds four GET operations. Core scopes each read to the
`agentId` path parameter. The BFF supplies the authenticated agent ID, checks
service entitlements and sends only the enabled service scope on list and earnings
requests. These reads never create, approve or retry a refund.

Dates are inclusive IST calendar days in `YYYY-MM-DD`. Convert `from` to midnight
at `+05:30` and use the midnight immediately after `to` as the exclusive upper
bound. Accept 1–31 calendar days, rejecting invalid or reversed dates. For example,
`from=2026-11-21&to=2026-11-21` covers `2026-11-20T18:30:00Z` through, but
excluding, `2026-11-21T18:30:00Z`. Response timestamps use UTC and money uses paise.

The request examples below use agent `00000000-0000-4000-8000-000000000001`.
Each request also carries `X-Request-ID`.

### List refunds

```http
GET /v1/agents/00000000-0000-4000-8000-000000000001/refunds?from=2026-11-21&to=2026-11-21&status=reversed&services=recharge,bbps&limit=25
```

```json
{
  "items": [
    {
      "id": "refund-381",
      "service": "recharge",
      "status": "reversed",
      "amount": 24900,
      "requestedAt": "2026-11-21T05:00:00Z"
    }
  ],
  "nextCursor": null
}
```

Filter by refund `requestedAt`. Omit `status` to include all refund states and omit
`services` to include all payment services. The service filter is a comma-separated
list of `recharge`, `bbps`, `bc`, `settlement` and `aeps`. A refund is
`pending` while Core awaits a reversal, refund credit or release of a debit hold.
`refunded` means a refund credit posted, `reversed` means the original wallet debit
was reversed with a compensating credit, and `released` means a held debit was
released. A failed transaction with neither a posted debit nor a wallet hold has
no refund record.

Order by `requestedAt`, then `id`, both descending. The default page size is 25
and the limit is 1–100. Pass the opaque `nextCursor` (at most 200 characters) as
`cursor` with the same dates, status and services. The last page returns `null`.
An agent with no matching records receives an empty page. Invalid filters,
dates, limits or cursors return 422 `VALIDATION_ERROR`.

### Read refund details

```http
GET /v1/agents/00000000-0000-4000-8000-000000000001/refunds/refund-381
```

```json
{
  "id": "refund-381",
  "service": "recharge",
  "status": "reversed",
  "amount": 24900,
  "requestedAt": "2026-11-21T05:00:00Z",
  "originalTransaction": {
    "id": "txn-817",
    "amount": 24900,
    "state": "reversed",
    "createdAt": "2026-11-21T04:58:00Z"
  },
  "reason": "The partner reversed the payment.",
  "refundReference": "RF-000381",
  "creditedAt": "2026-11-21T05:02:00Z"
}
```

`amount` is the expected or actual refund amount, or the amount of the released
hold. Use `null` for `creditedAt` when no wallet credit posted and for
`refundReference` when a reference is unavailable. The reason is safe to show
to the agent and excludes customer identifiers. Return 404 `NOT_FOUND` for an
unknown refund or a refund owned by another agent and 422 `VALIDATION_ERROR`
for invalid path parameters.

### Read the commission and charges plan

```http
GET /v1/agents/00000000-0000-4000-8000-000000000001/commission/plan
```

```json
{
  "items": [
    {
      "service": "bbps",
      "label": "Bill payments",
      "slabs": [
        {
          "minAmount": 1,
          "maxAmount": 50000,
          "kind": "commission",
          "rate": { "type": "flat", "amount": 125 },
          "gstNote": null,
          "tdsNote": "Gross amount before any applicable TDS."
        },
        {
          "minAmount": 50001,
          "maxAmount": null,
          "kind": "commission",
          "rate": { "type": "percent", "basisPoints": 30, "maxAmount": 1000 },
          "gstNote": null,
          "tdsNote": "Gross amount before any applicable TDS."
        }
      ]
    }
  ]
}
```

The current plan is a single response with no pagination. Group by service and
offer a distinct label when a service has more than one schedule, such as NEFT
and IMPS. Within each schedule show slabs in ascending order with inclusive
bounds and `null` for an uncapped upper bound. The range uses the service
principal before charges and tax. A percentage is in basis points, so 30 means
0.30%. Apply it to the principal, round to the nearest paise, add any
`baseAmount` and apply `rate.maxAmount` as the final cap. GST and TDS notes
describe the applicable treatment. Return 200 with empty `items` when no plan
applies and 422 `VALIDATION_ERROR` for invalid path parameters.

### Read commission earnings

```http
GET /v1/agents/00000000-0000-4000-8000-000000000001/commission/earnings?from=2026-11-01&to=2026-11-21&services=bbps
```

```json
{
  "from": "2026-11-01",
  "to": "2026-11-21",
  "earned": 393,
  "items": [{ "service": "bbps", "earned": 393, "transactionCount": 2 }]
}
```

Use the commission earning date for the IST window. `earned` is gross
commission in paise before TDS and equals the sum of the service earnings.
`transactionCount` counts contributing transactions. Charges do not count as
earnings. The optional `services` filter has the same syntax as refunds. Return
everything in one response, with zero and empty `items` when nothing qualifies.
Invalid dates, service codes or path parameters return 422 `VALIDATION_ERROR`.
All four reads may return 503 `SERVICE_UNAVAILABLE` with `Retry-After`.

The simulator projects refunds from payment transactions and wallet reversal
credits, and calculates example earnings from currently successful payments
completed in the selected window. When a simulated transaction reverses, its
earnings drop out of its original period. Existing `pending_failure` and
`reversal` scenarios exercise the refund states. On a local or test simulator,
`POST /_sim/dashboard/seed` with `{ "agentId": "…" }` creates two recharge and
two bill-payment examples through the regular transaction path. It reuses
transaction references for the same agent and IST day. Start with sufficient
wallet funds and clear custom scenario overrides for the example agent.

## Device booking

Draft `1.0.0-draft.10` adds four operations for agents to buy RD fingerprint scanners and
mATM devices and to track delivery. The booking is a money write: Core debits the
agent's wallet with a transaction whose `service` is `devices`, so it appears in the
statement, the wallet and the change feed like other payments. It never appears in the
refund and commission reports, which cover the five payment services. The BFF gates
bookings behind the agent's AePS entitlement.

| Operation             | Method and path                                  | Notes                                                     |
| --------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| `listDeviceCatalogue` | `GET /v1/devices/catalogue`                      | Models with paise pricing and availability.               |
| `createDeviceBooking` | `POST /v1/devices/bookings`                      | Money write; `Idempotency-Key` equals `clientRef`.        |
| `listDeviceBookings`  | `GET /v1/agents/{agentId}/devices/bookings`      | Newest first, `cursor` and `limit` (default 25, max 100). |
| `getDeviceBooking`    | `GET /v1/agents/{agentId}/devices/bookings/{id}` | Booking plus delivery events.                             |

Pricing is per unit in paise: `total` is price + deposit + subscription price + GST.
Create sends `modelId`, `quantity` (1-10), the delivery `address` and the `total` the
agent saw (`total` of the model times the quantity). Core rejects a different total with
409 `DEVICE_PRICE_CHANGED`, an unknown model with 404 `DEVICE_NOT_FOUND`, and an
unavailable one with 409 `DEVICE_UNAVAILABLE`. Insufficient balance, deadline expiry and
partner failure return a 201 booking whose `status` is `failed` and whose
`payment.reason` carries the code, as for other creates. The booking `id` equals the
wallet transaction ID. Core stores the delivery address with the booking, not in the
transaction feed or statement; do not log it.

Booking `status` is one of `pending`, `failed`, `booked`, `dispatched`, `delivered`,
`cancelled`, `refunded`. A booking moves `pending` to `booked` or `failed`; a booked
order moves to `dispatched` (with `courier`, `trackingNumber`, `dispatchedAt`) and then
`delivered` (`deliveredAt`); a booked order can instead become `cancelled` and then
`refunded` when Core returns the money. `events` lists each state with its time, oldest
first. The simulator dispatches five minutes after booking and delivers five minutes
after that; `POST /_sim/devices/dispatch` with `{ agentId, id, status }` advances a
booking to `dispatched` or `delivered` immediately, and the `reversal` scenario drives
`cancelled` and `refunded`.

The generated [device booking](core-handover/devices.md) page has request and response
examples for every status.

### Agent location on writes (draft 45)

The BFF sends the validated device fix in the optional X-Agent-Geo header
on Core writes made for an agent request. The header contains one JSON object
using the same schema as onboarding capture geo: latitude (−90 to 90),
longitude (−180 to 180), accuracyM (nonnegative integer), fixAt (ISO UTC
timestamp), precision (precise or approximate), and mock (boolean).
Reads and background or non-agent writes can omit it. Invalid metadata receives
a field-free 422 response. Location is stored with the original transaction
when created and excluded from responses and idempotency comparisons.

### Subscription status and sub-agent dispatch (draft 44)

Paths are relative to `/v1/agents/{agentId}/devices`.

| Operation                 | Method and path                    | Purpose                                                                        |
| ------------------------- | ---------------------------------- | ------------------------------------------------------------------------------ |
| `listDeviceSubscriptions` | `GET /subscriptions`               | List subscription statuses by start date, newest first.                        |
| `lookupDispatchRecipient` | `POST /dispatch-recipients/lookup` | Resolve a 10-digit Indian mobile to the caller’s active sub-agent ID and name. |
| `dispatchDevices`         | `POST /dispatches`                 | Record an allocation of purchased units to a sub-agent.                        |
| `listDeviceDispatches`    | `GET /dispatches`                  | List dispatch summaries newest first.                                          |
| `getDeviceDispatch`       | `GET /dispatches/{id}`             | Read an agent-scoped receipt by the original `clientRef`.                      |

Subscription records carry a device, optional serial, plan, start date, optional end
and renewal dates, and status (`active`, `expired`, `pending`, `cancelled`). The list
includes all statuses. Both lists accept `cursor` and `limit` (default 25, maximum 100) and return a nullable `nextCursor`.

Booking lists return `remainingQuantity` for dispatch selection. The property is
optional on the wire for compatibility with draft 43, and draft 44 providers
should populate it on list rows. Zero denotes an ineligible or fully allocated
order. A dispatch takes the booking ID, looked-up recipient ID, quantity and one
shipping-details string. Core checks current recipient ownership and status,
order ownership and eligibility, and `quantity <= purchasedQuantity - alreadyDispatched`
under the same transaction that records the allocation. The simulator allows
settled purchases outside its cancellation/refund scenario. It records the
allocation without a wallet debit. The receipt includes the saved recipient and
device names, quantity, shipping details, recording time and `recorded` status.

Dispatch requires a distributor. The BFF verifies a fresh six-digit TPIN before
each write, including a replay. TPIN stays in the BFF. Core matches `Idempotency-Key`
to `clientRef`, uses that reference as the receipt ID and returns 201 on creation
or 200 on the same request. A changed request on the same key returns 409
`IDEMPOTENCY_CONFLICT`. Core returns 404 for an unavailable recipient, purchase or
receipt, and 409 `DEVICE_DISPATCH_QUANTITY_UNAVAILABLE` for insufficient stock.
The BFF resolves an uncertain result through its idempotency key and the Core
receipt read. A missing receipt can still be followed by the original write
completing. A retry uses the same payload and key. Keep shipping details and the
lookup mobile out of logs and audit metadata.

**Questions for the Java team**

Does dispatch transfer stock, ownership or both? Who fulfils shipping, and
which events, tracking details and reversal rules will Core expose? Can a paid
order be allocated before physical delivery? Which directory states qualify a
recipient? Confirm when subscriptions start, who renews them, how they are billed
(see question 36), and whether dispatch moves the subscription or serial assignment.

## Registration and session redirects (draft 46)

Paths below are relative to `/v1/agents/{agentId}/registration`.

| Operation                | Method and path             | Purpose                                                                 |
| ------------------------ | --------------------------- | ----------------------------------------------------------------------- |
| `listRegistrations`      | `GET /` (registration root) | Return `{ items, redirect? }` with only options available to the agent. |
| `getRegistrationStep`    | `GET /{option}`             | Resume the current step for this agent and option.                      |
| `submitRegistrationStep` | `POST /{option}`            | Accept `{ stepId, payload, clientRef }` and return the next step.       |

Each item has `option`, `titleCode`, `status`, `retryAllowed`, and optional
`reasonCode`, `currentStepId`, and `title: { en, hi }` for configured labels. Statuses are
`not_started`, `in_progress`, `pending_review`, `active`, and `rejected`.
Clients render only the items returned by Core and resume from the current step on a reload.

Every step carries a version-specific opaque `stepId` and a `kind`:

| Kind        | Step data                                                                                                                                                                                             | Payload                                                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `form`      | `fieldSchemaVersion: 1`, `fields` from the shared onboarding field schema, and `hi` with translations keyed by the fields' text references. English fallback is the onboarding text reference's `en`. | Object keyed by field key.                                                                                                     |
| `otp`       | `challengeId`, UTC `resendAfter` and `expiresAt`.                                                                                                                                                     | `{ action: "verify", challengeId, otp }` or `{ action: "resend", challengeId }`. Resend returns a fresh challenge and step ID. |
| `biometric` | `capture: { provider: "rd", modality: "finger" or "face", pidOptions }`.                                                                                                                              | `{ outcome: "captured", pidData }`, `{ outcome: "rd_missing" }`, or `{ outcome: "capture_failed" }`.                           |
| `info`      | `messageCode` and optional `action` (`continue` or `retry`).                                                                                                                                          | `{ action }` when the step advertises an action.                                                                               |
| `done`      | Final `status` (`active`, `pending_review`, or `rejected`) and optional `reasonCode`.                                                                                                                 | No actions.                                                                                                                    |

The write key is a UUID in `Idempotency-Key`, equal to `clientRef`. Core atomically
stores the successful result with the transition. Reusing the key for the same agent,
option and step returns the original result before checking the current step. A new key
for a stale step returns 409 `REGISTRATION_STEP_STALE`. A retry on the current terminal
step returns 409 `REGISTRATION_RETRY_REFUSED`. The client invites a retry only where
the server advertises it. OTP can return 409 `REGISTRATION_OTP_COOLDOWN` or
`REGISTRATION_OTP_EXPIRED`, and 422 `REGISTRATION_OTP_INVALID`. Retain the same key
when retrying an uncertain submission and use a new key for a new action.

Portal routes use `/v1/registration` and app routes use `/app/registration/v1` with the
same list, GET, and POST shape. Public submits omit `clientRef` and carry the
header. The BFF checks current form payloads using the shared onboarding evaluator,
returning 400 `REGISTRATION_FORM_INVALID` with field paths and message codes in
`fieldErrors`. Core validates again at the transition. Localized titles and result
messages can be included by the BFF. Registration has no TPIN challenge.
For request-schema errors, the BFF and admin-api expose stable field message codes
in their public Problem responses. Clients look up the code in their language pack
and match the path to the form control, using dots for nested fields and brackets
for array indexes. The `$` path identifies a request-level error. This is a public API
convention and requires no change to the Core request or response schema.
Location follows draft 45. The BFF audits authenticated submits with request metadata
and location. Aadhaar, OTP and PID are forwarded only to Core and excluded from BFF
storage, logs, audit metadata, responses and idempotency records. Core must also
exclude them from logging and response data.

Core may add `redirect: { target, reason }` to the list and any step response.
The BFF uses the list redirect on portal `GET /v1/me` and app
`GET /app/auth/v1/session` after authentication. Redirects have a stable reason code
and the same in-app route on both surfaces: `/registration` or
`/registration/<option>` on web, `rd://registration` or `rd://registration/<option>`
on app. An option starts with a lowercase Latin letter and has up to 63 additional
lowercase Latin letters, digits, underscores or hyphens. Targets are exact and
case-sensitive. The BFF and clients ignore all other targets, including hosts,
extra segments, encodings, query strings and fragments. A redirect is a navigation
hint and does not grant access.

## Agent KYC

Draft `1.0.0-draft.12` adds six operations for an agent's own eKYC (Aadhaar OTP, then a
fingerprint), re-KYC, and a distributor's list of pending partner KYC. Core owns the
KYC record and talks to the identity provider and partner banks. The Aadhaar number, the
OTP and the PID block are passed through only: Core must not log them, and the BFF never
stores them. The BFF sends them in POST bodies, never in URLs.

| Operation                 | Method and path                            | Notes                                                        |
| ------------------------- | ------------------------------------------ | ------------------------------------------------------------ |
| `getAgentKyc`             | `GET /v1/agents/{agentId}/kyc`             | Status, per-partner status, any open session.                |
| `startAgentKycOtp`        | `POST /v1/agents/{agentId}/kyc/otp`        | Aadhaar and `consent: true`; sends the OTP, opens a session. |
| `resendAgentKycOtp`       | `POST /v1/agents/{agentId}/kyc/otp/resend` | Three sends per session, 30 second cooldown.                 |
| `verifyAgentKycOtp`       | `POST /v1/agents/{agentId}/kyc/otp/verify` | Moves the session to the biometric step.                     |
| `submitAgentKycBiometric` | `POST /v1/agents/{agentId}/kyc/biometric`  | PID and device info; completes eKYC.                         |
| `listPartnerKyc`          | `GET /v1/agents/{agentId}/kyc/partners`    | Pending items for managed agents, `cursor` and `limit`.      |

`status` is `not_started`, `in_progress`, `verified`, `rejected` (with a `reason`) or
`rekyc_due`. `partners` repeats the status for each partner bank. When the status is
`rekyc_due`, the same start call opens a session with `mode: "rekyc"`; starting while
verified and not due returns 409 `KYC_ALREADY_VERIFIED`. Core keeps one open session per
agent and the Aadhaar number from the start call, so the later steps send only the
`sessionRef`. The OTP is valid for 10 minutes, a session allows three sends and three
wrong OTPs, and a resend waits 30 seconds (`429` with `Retry-After`). A completed eKYC
sets `rekycDueAt` one year ahead. A failed biometric needs a new capture, because the PID
block is single use. A bank outage is `503 SERVICE_UNAVAILABLE` with `Retry-After`.

The simulator picks the outcome from the Aadhaar number: `234567890009` is not found,
`234567890013` and `234567890050` simulate a bank outage at the OTP and biometric step,
`234567890021` fails the biometric match, `234567890045` reports an unregistered device,
and `234567890032` ends in a rejection. Any other valid number succeeds; the OTP is
`123456`. `POST /_sim/kyc/state` sets an agent to `reset`, `verified`, `rekyc_due`,
`rejected`, or expires the OTP (`expire_otp`). `POST /_sim/kyc/partners` seeds four
managed-partner items for an agent.

### KYC record and documents (draft.12)

Four read operations show the data captured at onboarding and the uploaded documents,
for the agent itself, for a distributor's managed agent, and for back-office support
(which calls the agent operations with the target agent's ID).

| Operation               | Method and path                                                                 |
| ----------------------- | ------------------------------------------------------------------------------- |
| `getAgentKycRecord`     | `GET /v1/agents/{agentId}/kyc/record`                                           |
| `getAgentKycDocument`   | `GET /v1/agents/{agentId}/kyc/documents/{documentId}`                           |
| `getPartnerKycRecord`   | `GET /v1/agents/{agentId}/kyc/partners/{partnerAgentId}/record`                 |
| `getPartnerKycDocument` | `GET /v1/agents/{agentId}/kyc/partners/{partnerAgentId}/documents/{documentId}` |

The record is dynamic: `captured` is a list of sections `{ key, title, fields[] }` with
fields `{ key, label, value, masked }`, and `documents` is a list `{ documentId, type,
label, contentType, sizeBytes, uploadedAt, status (accepted|pending|rejected), reason }`.
Core decides which sections, fields and document types exist and supplies the labels; the
portals do not hard-code any of them (an unknown `type` still renders, as a download).
Core masks sensitive values. Aadhaar shows only the last four digits (`masked: true`),
and the BFF never receives the full number, the PID block or a raw account number.
When PAN is masked or withheld from the caller, Core also masks the PAN embedded
in GSTIN. It keeps the two-digit state code, shows the last four PAN characters
and preserves the three-character GSTIN suffix. For example, PAN `XXXXXX123A`
corresponds to GSTIN `29XXXXXX123A1Z0`. Captured GSTIN fields carry `masked: true`.

A document is returned as JSON with the file in `contentBase64`, plus `contentType`
(`application/pdf`, `image/jpeg`, `image/png` or `image/webp`), `filename` and `sizeBytes`
(the decoded length). Maximum size is 5 MiB decoded. Base64 JSON keeps the Core client
JSON-only, as for the IIBF certificate. The BFF checks the content type and the file
signature, then serves the bytes with `Content-Disposition: inline`, `Cache-Control:
no-store` and `X-Content-Type-Options: nosniff`; it never logs bytes, values or filenames.
`documentId` is opaque (`[A-Za-z0-9_-]`, 8 to 64 characters). Unknown records are `404
KYC_RECORD_NOT_FOUND` (draft.24; the local simulator still synthesizes records for any agent
ID to support fixtures and e2e tests); unknown document IDs are `404
KYC_DOCUMENT_NOT_FOUND`; a partner the agent does not manage is `403
KYC_PARTNER_NOT_ALLOWED`. The simulator generates five documents per agent (PDF and PNG,
one of them rejected, one of a type the UI has never seen, `shop_photo_night`), from the
agent ID, with no stored fixtures.

The generated [kyc](core-handover/kyc.md) page has request and response examples
for every status.

## Back-office KYC reviews

Draft `1.0.0-draft.19` adds six operations used by admin-api over Core service transport.
Core owns each submitted record, its document versions and its final outcome. Admin-api
owns officer assignment, queue presentation, permissions and reports. It uses the opaque
`reviewId` to read and decide a case.

| Operation                   | Method and path                                              |
| --------------------------- | ------------------------------------------------------------ |
| `lookupAgent`               | `POST /v1/agents/lookup`                                     |
| `listKycReviews`            | `GET /v1/kyc/reviews`                                        |
| `getKycReview`              | `GET /v1/kyc/reviews/{reviewId}`                             |
| `getKycReviewDocument`      | `GET /v1/kyc/reviews/{reviewId}/documents/{documentId}`      |
| `classifyKycReviewDocument` | `PUT /v1/kyc/reviews/{reviewId}/documents/{documentId}/type` |
| `decideKycReview`           | `POST /v1/kyc/reviews/{reviewId}/decision`                   |
| `correctKycProfile`         | `POST /v1/kyc/reviews/{reviewId}/corrections`                |
| `listKycReviewReasons`      | `GET /v1/kyc/reasons`                                        |

The list filters by optional `status` (`pending`, `approved`, `rejected`), exact
10-digit `agentMobile` or uppercase 10-character `agentPan` (mutually exclusive;
return `422 VALIDATION_ERROR` if both are supplied), and submission date. Supply `submittedFrom` and
`submittedTo` together as inclusive UTC calendar dates (`YYYY-MM-DD`), with a maximum
of 31 calendar days. Omitting both gives an unbounded date range. Pages use an opaque
`cursor` with the same filters, sorted by `submittedAt` descending and then `reviewId`
descending. `limit` defaults to 25 and is capped at 100. Summaries carry the review and
agent IDs, agent mobile, nullable `agentPanMasked` (`XXXXXX234F`), agent name, submission and nullable decision timestamps, status,
version, and document count. Full Aadhaar and PAN numbers are excluded from summaries.
Mobile/PAN filters and review content must be kept out of request logging.

`POST /v1/agents/lookup` (draft.26) resolves a registered agent by either `mobile`
(10 digits starting with 6–9) or uppercase `pan` (`[A-Z]{5}[0-9]{4}[A-Z]`) in the
JSON request body (never in a query string, keeping edge logs free of PII). Supplying
both or neither returns `422 VALIDATION_ERROR`. It returns `200` with `Cache-Control: no-store`
and `{ agentId, mobile, mobileMasked, panMasked, name, status }` (`status`: `pending`,
`active`, or `inactive`), or `404 NOT_FOUND` when no agent matches.

### Changes in `1.0.0-draft.26` (for the Java team)

- `GET /v1/kyc/reviews` (`listKycReviews`): added optional `agentPan` query filter (uppercase PAN `[A-Z]{5}[0-9]{4}[A-Z]`, mutually exclusive with `agentMobile`; return `422 VALIDATION_ERROR` if both are passed) and optional nullable `agentPanMasked` (`XXXXXX234F`) on `KycReviewSummary` / `KycReviewDetail` / `KycCorrectionResult`. Full PAN is never returned.
- `POST /v1/agents/lookup` (`lookupAgent`): new operation taking `{ mobile }` or `{ pan }` in the POST body (never in URL query strings) and returning `{ agentId, mobile, mobileMasked, panMasked, name, status }` with `Cache-Control: no-store`, or `404 NOT_FOUND`. Used by back-office staff searches and future re-KYC lookup by PAN.

Detail adds draft.12 captured sections, with masked Aadhaar, PAN and GSTIN values, and document
metadata including the current type, verified `contentType`, decoded `sizeBytes` and
status. It also has `decisionHistory`, empty for a pending review and containing the
final decision once closed. File content uses the draft.12 media types, signature and
decoded size rules and the 5 MiB limit. The classification changes the type key while
the captured label, file and ID stay fixed.

A submission starts at version 1. Classification and decision require `actorRef` (an opaque staff
identifier of 1–128 letters, digits or `._:-` characters), `expectedVersion`, and an
`Idempotency-Key` UUID equal to `clientRef`. Each successful write increments the version
and records the actor in Core's audit. The same key and request on the same review
replays the original response, including after closure. Reuse with a changed body or
target within that review returns `409 IDEMPOTENCY_CONFLICT`. A new write on a closed
review returns `409 KYC_REVIEW_CLOSED`. A stale version on a pending review returns
`409 KYC_REVIEW_VERSION_MISMATCH`. Classification returns the changed document and version.
Deciding returns the updated summary.

The officer supplies a case outcome, one decision for each exact document ID, and a
final `remark` of 1–500 characters after trimming. Approval requires every document
approved. Each rejected document requires a catalogue `reasonCode` (from the closed
`GET /v1/kyc/reasons` enum: `DOCUMENT_UNREADABLE`, `KYC_DOCUMENT_MISMATCH`,
`DOCUMENT_EXPIRED`, `INFORMATION_MISMATCH`, or `OTHER` with the remark) and may
include an optional `field` key (e.g. `personal.dob`, `bank.ifsc`). Case rejection
requires a case reason (and optional `field`) or at least one rejected document with a reason. Approved
documents must have unique types, including in a rejected case. Invalid decisions or
unknown reason codes return `422 VALIDATION_ERROR`. Missing reviews and file references
return `404 KYC_REVIEW_NOT_FOUND` and `404 KYC_DOCUMENT_NOT_FOUND` respectively.

The final decision, all document outcomes and the agent's KYC status commit together.
Approval sets `verified` with a verification timestamp. Rejection sets `rejected` with a
catalogue reason, using the case reason if supplied and otherwise the first rejected
document's reason in the review's document order. Completed reviews remain readable.

On local and test deployments, fixture provisioning seeds one pending review per
registered fictional fixture agent with a mobile in `9999000001`–`9999000006`, using
stable IDs and generated PNG/PDF files. Submission dates are staggered by fixture
mobile from the day of seeding (UTC). `POST /_sim/kyc/reviews/seed` accepts
`{ agents: [{ agentId, mobile }] }` and preserves existing reviews. Fixture reset
clears the selected agents' reviews and write receipts, along with the KYC status when
it still comes from one of those decisions. The fixture tool reseeds pending reviews
after reset. The simulator allows one pending review per agent and sets re-KYC due one
year after an approval.

See the [generated KYC review examples](core-handover/kyc-reviews.md).

### Staff profile corrections (draft.21)

`POST /v1/kyc/reviews/{reviewId}/corrections` takes the latest completed review ID
and its `expectedVersion`. Supply the staff `actorRef`, a catalogue `reasonCode`,
a trimmed `reason` of 1–500 characters, and an `Idempotency-Key` UUID equal to
`clientRef`. A correction can change `name`, `email`, `dob` (ISO date, age 18+
on the UTC submission date), `shopName`, `shopAddress` or `poaAddress`. Only
supplied fields change. The simulator writes these fields in the captured sections
`personal` (name, email, DOB), `business.name` or `shop.shop_name`,
`shop.address` and `address.proof_address`. Shop name can be cleared.

Send at least one field or replacement document. Each replacement names a distinct
existing document slot by `documentId` and uses the verified file contract from the
review viewer. Types and labels come from the source review's document catalogue.
PDF, JPEG, PNG and WebP signatures must match the declared type and decoded length.
Each file is limited to 5 MiB and replacements can total up to 10 MiB decoded.
The new review uses fresh IDs for replacement files and carries forward the other
files. Every document in the new review starts pending.

Core records the staff actor, reason and source reference in the new review and
returns its pending summary at version 1. The correction and its idempotency
receipt commit together. Agent KYC status reads `in_progress` until the decision.
The original review and its files remain readable with the original version and
outcome. The corrected snapshot becomes the effective KYC record after approval.
An exact replay returns the original result even after a later decision. A changed
body with the same key returns `409 IDEMPOTENCY_CONFLICT`. An open review for the
agent returns `409 KYC_REVIEW_OPEN`. An old completed review or stale version
returns `409 KYC_REVIEW_VERSION_MISMATCH`. Missing reviews return
`404 KYC_REVIEW_NOT_FOUND`. Invalid fields, reason, documents and key mismatches
return `422 VALIDATION_ERROR`.

## Agent onboarding and re-KYC

Draft `1.0.0-draft.20` adds the Core application record, applicant-submitted
evidence and partner outcomes. The BFF owns applicant identity, mobile and email
OTP, resumable sessions, file intake and step orchestration. Core trusts the
authenticated BFF to act for the applicant identified by the opaque application
ID. The service API uses the approved [P8 flow](p8-onboarding-flow.md).

Paths in the table are relative to `/v1/onboarding`. In application-scoped paths,
`{id}` is the `applicationId`.

| Method and path                                  | Result                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `POST /applications`                             | Create a draft with mobile, PAN, agent type, locale `en` or `hi`, and optional `assistedByRef`.               |
| `POST /applications/rekyc`                       | Create a correction draft from the agent's latest approved or rejected review, with optional `assistedByRef`. |
| `GET /applications/{id}`                         | Read the current draft or the submitted application with its live review status.                              |
| `PUT /applications/{id}/sections`                | Replace the personal, address, declarations or business section in full.                                      |
| `POST /applications/{id}/documents`              | Register or replace evidence of one type.                                                                     |
| `POST /applications/{id}/pan-check`              | Check PAN status and compare the supplied name with the partner name.                                         |
| `POST /applications/{id}/pan-declaration`        | Record the chosen name and consent after a PAN mismatch.                                                      |
| `POST /applications/{id}/aadhaar-otp`            | Start online Aadhaar eKYC with consent.                                                                       |
| `POST /applications/{id}/aadhaar-otp/resend`     | Reissue an OTP for the active session reference.                                                              |
| `POST /applications/{id}/aadhaar-otp/verify`     | Verify the OTP and save the masked identity result.                                                           |
| `POST /applications/{id}/wallet`                 | Start a pending hosted identity wallet attempt with consent.                                                  |
| `GET /applications/{id}/wallet/{attemptId}`      | Read the wallet outcome and masked identity result on success.                                                |
| `POST /applications/{id}/gstin-check`            | Check the saved GSTIN and return the legal name and status.                                                   |
| `GET /lookups/pincodes/{pincode}`                | Read state, district and tehsil choices.                                                                      |
| `GET /lookups/ifsc/{ifsc}`                       | Read bank and branch.                                                                                         |
| `POST /applications/{id}/bank-checks`            | Confirm applicant-entered or OCR-prefilled details and start penny drop.                                      |
| `GET /applications/{id}/bank-checks/{attemptId}` | Read penny-drop status, returned name, match result and score.                                                |
| `POST /applications/{id}/bank-mismatch-consent`  | Record acceptance of the current verified account's mismatched name.                                          |
| `POST /applications/{id}/bank-ocr`               | Extract provisional bank fields from the current registered bank proof.                                       |
| `POST /applications/{id}/agreement-consent`      | Record accepted terms version and Core timestamp.                                                             |
| `POST /applications/{id}/agreement`              | Generate the PDF for the accepted terms and return its metadata.                                              |
| `GET /applications/{id}/agreement/{documentId}`  | Read the current agreement PDF with its decoded size and SHA-256.                                             |
| `POST /applications/{id}/esign`                  | Start a pending hosted signature attempt against the generated PDF.                                           |
| `GET /applications/{id}/esign/{attemptId}`       | Read the signature outcome and signed document metadata on success.                                           |
| `POST /applications/{id}/submit`                 | Validate the application and create a pending KYC review atomically.                                          |

Writes return the application at the committed version. Creation returns HTTP 201
at version 1, and an identical replay returns HTTP 200 (draft.24). All writes carry `X-Request-ID` and an `Idempotency-Key` UUID equal
to `clientRef`. The key is scoped across onboarding writes. The fingerprint uses the
operation, path and all body fields except the top-level `captureContext`. A matching
fingerprint replays the saved response and keeps the first request's context. A different
fingerprint returns `409 IDEMPOTENCY_CONFLICT`. A committed invalid OTP guess also replays with the
same key. Supply the latest `expectedVersion` on every update. A stale version
returns `409 ONBOARDING_VERSION_MISMATCH`. Writes against incompatible application
or attempt states return 409. Invalid input returns 422. Missing references return 404. If a partner completes during polling, the application advances one version.
Read the application again before writing. Attempt IDs are scoped to the
application and operation. Superseded bank and hosted attempts retain pollable
outcomes. Application and partner responses use `Cache-Control: no-store`.

The PAN check stores the partner name, PAN status and case-insensitive name
comparison. On mismatch the applicant declares one of the two names and Core
records the declaration timestamp. New applications require an active PAN and a
personal name consistent with the match or declaration. Aadhaar OTP shares the
existing six-digit OTP and checksum-validated Aadhaar input rules. Session expiry
is ten minutes, resend cooldown is 30 seconds, and each session allows three
sends and three guesses per send. Core returns the last four digits, name, DOB,
address and a photo-present flag. The BFF passes through the Aadhaar number and
OTP without logging or persisting them. The Core simulator stores masked Aadhaar
and internal session counters. Keep bodies, file content, identity values and
hosted URLs out of operational logs and telemetry.

Wallet and eSign session starts accept an optional HTTPS `returnUrl` (no credentials or
fragment) and return an HTTPS `redirectUrl` plus an optional `openInBrowser` boolean
(draft.27; absent or `false` uses the in-app WebView; `true` requests an external Auth Tab
or browser when the provider requires it). When the hosted session finishes (success,
cancel, or failure), the hosted page redirects the user agent to `returnUrl` with only
non-secret query parameters (`attemptId` and `outcome`). Configure `HOSTED_PROVIDERS`
(replacing deprecated `ONBOARDING_REDIRECT_ORIGINS` and `PG_REDIRECT_ORIGINS`) with exact
HTTPS origins, optional `openInBrowser`, and `returnPath` per provider (`aadhaarWallet`,
`esign`, `pg`). The HTTP client rejects credentials in URLs and rejects origins outside the
configured list. An empty or omitted list uses the HTTPS-only check in production and
defaults to `https://onboarding.example` in local and test. Core owns callback validation,
correlation and reconciliation. The BFF polls Core and treats return-URL navigation or
closure solely as a prompt to check status. The simulator serves interactive hosted pages
for local testing.

In draft.29, `POST /v1/onboarding/applications/{applicationId}/submit` accepts
optional `captureContext` for both new applications and re-KYC. Save the snapshot
atomically with the pending review and return it on
`GET /v1/kyc/reviews/{reviewId}`. Reviews created without a snapshot omit the field.

`captureContext.device` contains nullable `manufacturer`, `model`, `os`
(`android;<release>;<apiLevel>`), `appVersion` (`<versionName>+<versionCode>`)
and `installId` (UUID). The `geo` and `geocode` members are nullable.
A location fix has `latitude`, `longitude`, integer `accuracyM`, UTC `fixAt`,
`mock` and `precision` (`precise` or `approximate`). Geocode has nullable
`line`, `subLocality`, `locality`, `district`, `state`, `pincode` and `country`.
The BFF supplies `serverIp` (IPv4 or IPv6) from its trusted-proxy resolution.
Treat the snapshot as sensitive KYC data and omit it from application logs.

The `address` section accepts an optional `entryMode` (`"lookup" | "manual"`, default `"lookup"` in draft.28). In `"lookup"` mode, Core validates `state`, `district` and `tehsil` against the pincode directory; in `"manual"` mode, Core validates `state` against the official Indian state/UT list and `district`/`tehsil` format (2–80 characters, letters, spaces and `. - ' ( )`), and stores `entryMode: "manual"` with the address and in the KYC review snapshot (`addressEntryMode` and `captured` address `entry_mode`). A subsequent `"lookup"` save resets `entryMode` to `"lookup"`.
at `/_sim/onboarding/hosted/{wallet|esign}/{attemptId}` that redirect to `returnUrl` on
submission, and still resolves pending attempts on the first status poll at or after one
second. Use `POST /_sim/onboarding/hosted-mode` to toggle `openInBrowser: true` on
simulator attempts. Real Core may also resolve attempts from authenticated partner
callbacks.

Registration follows draft.12/19 JSON transport with canonical base64, the
decoded length, approved media type and matching file signature, and a SHA-256
hex digest. The maximum decoded size is 5 MiB per file. Registered files have
opaque IDs and are immutable. Replacement installs new evidence under a new
ID. Supported type keys are `pan_card`, `aadhaar_front`, `aadhaar_back`,
`business_proof`, `shop_photo`, `selfie_with_store`, `bank_proof` and
`signed_agreement`. Core registers the signed agreement after verified eSign.
Photos and Aadhaar captures use image media types. OCR fields are provisional
until confirmed through a bank check. Consent binds to the current mismatch
attempt and must be recorded again for any replacement bank check that mismatches.

New applications require personal, address, declarations with a PEP answer and
self-declaration, and business sections. Both types require PAN, completed
Aadhaar eKYC, successful penny drop with any required mismatch consent, PAN
card, shop photo, selfie with store and cheque/passbook. Distributors also
require business proof. If capturing Aadhaar images, supply both sides.
GSTIN verification is optional for both types and never gates submission.
The business section write accepts the full GSTIN. Application responses,
including the GSTIN check result, always return it with the embedded PAN masked.
Consent and the signed document are required. Changes to new application data
or evidence invalidate the unsigned or signed agreement for that revision.
Failed and cancelled signing attempts can be restarted against the current PDF.
A premature submit returns `422 ONBOARDING_INCOMPLETE` with the missing
`required` step keys. Submit freezes the draft and creates a draft.19
`pending` review snapshot, with masked identity/account fields and the
registered evidence. Core returns `status: submitted`, `reviewId` and
`reviewStatus: pending`. Subsequent reads follow the review's final outcome.

A re-KYC create request includes `sourceReviewId` and at least one unique section
or document target with a reason from the draft.19/draft.25 closed catalogue (`OTHER`
may carry a free `remark`) and an optional `field` key (e.g. `personal.dob`, `bank.ifsc`).
Each application document also exposes `reviewStatus` (`uploaded`, `accepted`, or
`rejected`) and, when rejected, `reasonCode`. Submit creates a
new review on the same `agentId`. The prior review remains final. Only listed
sections and documents are editable, and each listed correction must be complete.
Draft `1.0.0-draft.23` requires Core to carry forward a signed agreement from the
source review or, when it has no reusable agreement, from an earlier approved
application for the same agent. Core returns the inherited `signed_agreement`
in `documents`, with `esign: null`, and preserves the original `agreementConsent`
metadata when available. An inherited agreement satisfies consent even when the
original terms version and timestamp are unavailable. Corrections to other evidence
preserve an inherited agreement. A prior copy of a document rejected in the source
review cannot satisfy this rule. When there is no reusable signed agreement, Core
requires fresh consent and a successful eSign.
A PAN correction on an imported review may supply the existing PAN to Core
for verification. The simulator allows one initial application per mobile and
one correction draft per final source review. Both simulator reset operations
remove the scoped application, attempt, file and replay records.

### Onboarding simulator scenarios

Use fictional inputs only. An omitted ending or unlisted ending follows the
default scenario. The examples below are service API fixtures for local and test.

| Input                              | Default                                                              | Scenario                                                                                                                                     |
| ---------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| PAN final letter                   | Active, partner name Ravi Fictional                                  | `M` returns Asha Fictional and mismatches Ravi. `F` returns inactive.                                                                        |
| Aadhaar OTP                        | `234567890124` and OTP `123456` return masked identity               | `234567890009` is unknown, `234567890013` is unavailable, `234567890032` is rejected after OTP. Other six-digit OTPs count as wrong guesses. |
| Wallet, PAN final letter           | Pending → success                                                    | `W` pending → failed, `X` pending → cancelled.                                                                                               |
| GSTIN final character              | Active                                                               | `0` inactive.                                                                                                                                |
| Pincode and IFSC                   | `560001`, `110001` and the DMT IFSC fixture directory                | Other well-formed codes return 404.                                                                                                          |
| Bank account final digit           | Immediate match with score 100                                       | `2` pending → match, `3` pending → failure, `4` immediate mismatch, `5` pending → mismatch. A mismatch has score 45.                         |
| Bank proof SHA-256 final character | OCR returns account `120000004561`, `FICT0000001` and Ravi Fictional | `f` returns failed OCR.                                                                                                                      |
| Mobile final digit                 | eSign pending → success                                              | First eSign attempt on `7` fails, first on `8` cancels. A restart can succeed.                                                               |

See the [generated onboarding requests and responses](core-handover/onboarding.md).

## FOS / sub-agent management

Draft `1.0.0-draft.13` adds six operations for a distributor (the manager) to manage its
field-officer sub-agents. Core owns the sub-agent records and the rules; the BFF only lets
agents with the `distributor` role call them, confirms every write with the manager's TPIN,
and audits each write with the action and sub-agent ID only (no name, mobile or address).

| Operation                | Method and path                                            | Notes                                                              |
| ------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------ |
| `listSubAgentStates`     | `GET /v1/agents/{agentId}/subagents/states`                | States and union territories (`code`, `name`) for the address.     |
| `listSubAgents`          | `GET /v1/agents/{agentId}/subagents`                       | `search`, `status`, `cursor`, `limit`; mobile masked to last four. |
| `createSubAgent`         | `POST /v1/agents/{agentId}/subagents`                      | `Idempotency-Key` equals `clientRef`; starts `pending`.            |
| `getSubAgent`            | `GET /v1/agents/{agentId}/subagents/{subAgentId}`          | Status, address, services, `limit` and `managerLimit`.             |
| `setSubAgentStatus`      | `PUT /v1/agents/{agentId}/subagents/{subAgentId}/status`   | `active` or `inactive`, optional `reason`; same status is a no-op. |
| `updateSubAgentServices` | `PUT /v1/agents/{agentId}/subagents/{subAgentId}/services` | Switch services; optional `limit` in paise.                        |

Error codes: `403 SUBAGENT_NOT_MANAGER` (the agent is not a manager), `404 SUBAGENT_NOT_FOUND`
(missing, or another manager's sub-agent: answer the same so IDs cannot be probed),
`409 SUBAGENT_MOBILE_REGISTERED` (mobile numbers are unique), `409 SUBAGENT_STATUS_LOCKED`
(a `pending` sub-agent cannot be activated or deactivated), `409 IDEMPOTENCY_CONFLICT`,
`422 SUBAGENT_STATE_INVALID`, `422 SUBAGENT_PIN_INVALID`, `422 SUBAGENT_SERVICE_NOT_ALLOWED`
(a service the manager does not have) and `422 SUBAGENT_LIMIT_TOO_HIGH` (above the manager's
own limit). Only the manager's own services can be switched on, and the limit may not exceed
the manager's limit. The legacy `increaseLimit` is modelled as `limit`, the new per-transaction
limit in paise.

The simulator makes an agent a manager with `POST /_sim/subagents/seed` (`{ agentId, limit?,
services? }`): four sub-agents (two active, one inactive, one pending) and a manager limit of
10000000 paise with `recharge`, `bbps`, `bc` and `aeps`. A PIN code ending in `000` is
rejected as unknown. The generated [subagents](core-handover/subagents.md) page has request and
response examples for every status.

## UPI QR cash withdrawal

Draft `1.0.0-draft.14` adds six operations for UPI QR cash withdrawal. The customer pays a
dynamic UPI QR on their own app; the agent hands over cash; Core credits the agent's wallet
with the amount collected plus the agent's commission. It is not a `transactions` service:
a collection has its own resource and statuses, and no wallet debit is held, so the BFF
asks for no TPIN (as for wallet top-up). The BFF gates the routes by the `upi` entitlement,
rate-limits them, audits each create and cancel with the collection ID and amounts only (no
mobile number) and polls `getUpiCollection` for the status.

| Operation             | Method and path                                         | Notes                                                                 |
| --------------------- | ------------------------------------------------------- | --------------------------------------------------------------------- |
| `getUpiLimits`        | `GET /v1/agents/{agentId}/upi/limits`                   | Min, max, step, daily usage, quick amounts, QR validity (paise).      |
| `quoteUpi`            | `POST /v1/agents/{agentId}/upi/quote`                   | Fee, commission, `payable` and `walletCredit` for an amount.          |
| `createUpiCollection` | `POST /v1/agents/{agentId}/upi/collections`             | `Idempotency-Key` equals `clientRef`; returns the QR payload.         |
| `listUpiCollections`  | `GET /v1/agents/{agentId}/upi/collections`              | Inclusive IST `from` and `to` (31 days), `status`, `cursor`, `limit`. |
| `getUpiCollection`    | `GET /v1/agents/{agentId}/upi/collections/{id}`         | Current status; Core resolves due payments and expiry first.          |
| `cancelUpiCollection` | `POST /v1/agents/{agentId}/upi/collections/{id}/cancel` | Only while `pending`; repeating is a no-op.                           |

Amounts are integer paise. The customer pays `payable = amount + fee`; the agent hands over
`amount` in cash; on `success` Core credits `walletCredit = payable + commission` and posts
the statement entries. `createUpiCollection` repeats the limit checks and rejects a `payable`
that no longer equals `amount + fee` with `422 QUOTE_INVALID`. The consent flag is required
and must be `true`: the customer agreed to the terms shown to the agent.

Statuses: `pending` (waiting for payment), `success`, `failed` (the customer's bank
declined), `expired` (QR validity passed), `cancelled` (the agent cancelled),
`late_refunded` and `late_credited`. A payment that arrives after the QR expired is the late
case: Core decides whether to return the money to the customer (`late_refunded`, no wallet
credit) or to credit the wallet with `payable` (`late_credited`); `reason.code` is
`LATE_PAYMENT` for both. `reason` is also set for `failed` (`PAYMENT_DECLINED`), `expired`
(`QR_EXPIRED`) and `cancelled` (`CANCELLED`). Only `pending` can be cancelled.

Error codes: `403 UPI_SERVICE_DISABLED`, `404 UPI_COLLECTION_NOT_FOUND`,
`409 UPI_LIMIT_EXCEEDED` (daily limit), `409 UPI_DUPLICATE_COLLECTION` (a pending QR exists
for the same customer mobile and amount), `409 UPI_QR_EXPIRED` (cancel after expiry),
`409 UPI_STATE_INVALID` (cancel after success or failure), `409 IDEMPOTENCY_CONFLICT`,
`422 UPI_MOBILE_INVALID`, `422 AMOUNT_OUT_OF_RANGE` (below the minimum, above the maximum or
not a multiple of `step`) and `422 QUOTE_INVALID`.

The simulator uses Rs 100 to Rs 5,000 in steps of Rs 100, a daily maximum of Rs 50,000
(IST, pending and successful collections), a 0.5% customer fee, a 0.3% commission and a QR
that stays payable for 120 seconds. The customer behaviour follows the last two digits of the
mobile: `00` never pays (expires), `01` is declined (`failed`), `02` pays after expiry
(`late_refunded`), anything else pays after 8 seconds. `POST /_sim/upi/scenario`
(`{ agentId, scenario, paySeconds?, validitySeconds? }` with `default`, `success`, `expire`,
`fail`, `late_payment`, `late_credit` or `disabled`) overrides it for one agent and
`POST /_sim/upi/pay` (`{ agentId, id }`) makes the customer pay a pending QR now. The
generated [upi](core-handover/upi.md) page has request and response examples.

## Card payments and PG wallet

Draft `1.0.0-draft.36` supports Settle Now, Settle Later, bank account verification,
customer onboarding, quick stats and server-driven reports. All Core PG operations
are scoped to the agent under `/v1/agents/{agentId}/pg`. The permitted card inputs
are the first six and last four digits for payment and 6–8 BIN digits for a standalone
lookup. The customer enters full payment credentials on the provider's hosted page.
Keep OTPs, bank and card details, and hosted URLs out of logs and audits.

- **Settle Now** looks up the customer by mobile. The customer verifies a mobile OTP,
  completes hosted DigiLocker and supplies an email. The customer selects a bank account
  verified against that customer. The agent quotes using the Core category and fee
  config, then verifies a customer payment OTP bound to the account, amount, category,
  BIN, last four digits and fee. Core consumes this proof atomically with creation.
  Successful payment settles directly to the bank.
- **Settle Later** creates an agent-anchored card or net-banking checkout with the
  entered payer mobile. Successful payment credits `settlementAmount` (amount less
  fee) to the separate PG wallet. Settlement from this wallet pays `amount` to a
  saved, active agent PG account. Core quotes the service fee and GST, then deducts
  the amount and both charges atomically with the payout record.
- **Add bank account** resolves the bank by IFSC and verifies the submitted account
  number, IFSC and type through penny-drop. Confirming the returned verification
  reference activates the account. The existing beneficiary OTP endpoint supports
  previously pending accounts. New accounts use penny-drop and confirmation.
- **Reporting** uses successful records only. Core supplies the ordered report
  catalogue, filter definitions, headers, data rows and optional action names.
  PG destination fields are agent-scoped and captured on the payment or payout.
  See question 99 for the remaining Java confirmation.
- **Inter FT pull** uses the `pull` action in
  `GET /v1/agents/{agentId}/pg/reports/inter-ft`. The action's `reference` is the
  original push transfer ID. When present, `context` requires `counterpartyId`
  (agent ID string) and `remainingPaise` (non-negative integer paise of the
  original principal still available to pull). Core includes
  the context on actionable pushes with positive remaining principal. The portal
  disables pull for older rows that omit it. Display headers and cells are for reading
  only. Core rechecks the remaining principal and the counterparty's funds at submit.
  See question 100.

New sessions and settlements return 201. Core replays the same agent and
`clientRef` with the same intent as 200, or returns `409 IDEMPOTENCY_CONFLICT`
for a different intent. Core recalculates fees and returns `422 QUOTE_INVALID`
for a stale quote. The BFF requires the PG entitlement and verifies a fresh
six-digit TPIN before every payment or payout submit, including retries, and
before final account confirmation or account status changes. TPIN is never sent
to Core. The browser returns to the BFF-configured portal route with `id` for a
payment or `customerId` for DigiLocker. The UI reads status from the API.

[PG parity implementation](core-handover/pg-parity.md) specifies the operation
order, validation, errors, retry rules and simulator fixtures. The
[Core OpenAPI](../contracts/core-api/openapi.json) has the wire schemas.

## Insurance renewals and LIC premiums

Draft `1.0.0-draft.16` adds six agent-scoped operations under
`/v1/agents/{agentId}/insurance`.

| Operation                     | Method and suffix                  | Notes                                                                                                  |
| ----------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `listInsuranceRenewals`       | `POST /renewals/search`            | Optional case-insensitive search, status, limit and cursor. Includes `partner` and `vehicleNumber`.    |
| `listInsurancePartners`       | `GET /insurance/renewals/partners` | Returns configured renewal partners (`code`, `name`, `countdownSeconds`).                              |
| `getInsuranceRenewalRedirect` | `POST /renewals/{id}/redirect`     | Returns simulated/live `https://` partner redirect URL for the renewal policy.                         |
| `fetchLicPolicy`              | `POST /lic/fetch`                  | Policy number, policyholder email and birth date. Returns the payable premium and expiring `fetchRef`. |
| `quoteLicPremium`             | `POST /lic/quote`                  | Agent-bound `fetchRef`. Returns premium, fee, total and expiry.                                        |
| `payLicPremium`               | `POST /lic/payments`               | `fetchRef`, `expectedTotal` and `clientRef`. Set `Idempotency-Key` to `clientRef`.                     |
| `listLicPayments`             | `GET /lic/payments`                | Inclusive IST dates up to 31 days, optional status, limit and cursor.                                  |
| `getLicPayment`               | `GET /lic/payments/{id}`           | Current payment for the owning agent.                                                                  |

Policy numbers are 1–20 digits and preserve leading zeros. Send the birth date in
`YYYY-MM-DD`. Verify the lookup details against the provider before returning a
policy. Keep policy numbers, names, email addresses and birth dates out of logs
and audits. Renewal search accepts policy number, policyholder, product, due date,
amount or status, so it uses a POST body. Renewal rows have `due`, `overdue` or
`renewed` status. Return the report's `updatedAt` and `nextCursor`, where null marks
the final page. Continue with the same filters and cursor.

A new payment returns 201. Identical replays return 200 with the current payment,
even after the fetch expires. Bind the reference to the agent, fetch reference and
accepted total. Return 409 `IDEMPOTENCY_CONFLICT` if any of these change. Validate
the fresh quote and total before starting work. Concurrent requests for the same
premium cycle must produce at most one pending or successful payment across agents.
A failed attempt leaves the premium payable and needs a new reference for a new
attempt. The BFF checks a fresh TPIN on each submission, including replays.
The legacy LIC confirmation is a transaction PIN prompt.

Amounts are integer paise. `total = amount + fee`. Pending payments hold the
total against available balance. Success releases the hold and debits the total
exactly once, links the provider receipt reference to the payment, and posts a
wallet statement debit narrated “LIC premium”. LIC payments have dedicated
history and status resources. The wallet statement entry uses a null
`transactionId` and appears alongside other wallet entries. A failed payment
carries a Core failure `reason` (such as `INSUFFICIENT_BALANCE`, `LIMIT_EXCEEDED`,
`PARTNER_DECLINED`, `PARTNER_TIMEOUT`, or `DEADLINE_EXCEEDED`) and leaves no debit.
Core atomically releases any associated hold on failure. The portal uses the
payment ID to check pending status and offers the invoice on success.

Errors include 404 `LIC_POLICY_NOT_FOUND` for a missing policy or customer details
mismatch, 409 `LIC_ALREADY_PAID`, 409 `LIC_PAYMENT_IN_PROGRESS`, 422 `QUOTE_INVALID`
for a stale reference or changed total, and 404 `LIC_PAYMENT_NOT_FOUND` for
unknown or other-agent payments. See the [wire examples](core-handover/insurance.md).

The simulator accepts fictional policy details in the required format and keeps one
payable cycle per policy number. It returns a ₹1,250 premium and ₹5 service fee,
with a five-minute fetch reference. Suffix `01` declines, `02` holds funds and
succeeds after eight seconds, `03` is unknown, and `04` is already paid. Other
numbers succeed when the wallet can fund the debit.

## Versioning

Within v1, Core may add optional response fields at any time; the BFF ignores fields it
does not know. Enumerations are closed: service codes, transaction states, reason codes,
error codes, statement direction and currency. The BFF rejects values it does not know, so
a new reason code, error code or service code ships only after the BFF has been updated to
accept it (agree the value first, then the BFF release, then Core). A new transaction state
or transition, a removed or renamed field, or a changed meaning is breaking and requires
`/v2`.

## Cash collection (CMS)

### Employee cash pickup / drop (draft 43)

Paths are relative to `/v1/agents/{agentId}/cms`.

| Method and path                 | Purpose                                                                                                                                                          |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /employees/{code}`         | Look up an active seven-digit employee code. Return name, branch, hub, state and masked mobile. Unknown and inactive employees return distinct errors.           |
| `POST /depositions/quote`       | Validate employee and whole-rupee amount against Core limits. Return principal, fee and total in paise.                                                          |
| `POST /depositions`             | Authorize cash pickup for the confirmed total and issue the employee SMS OTP. Match the `Idempotency-Key` to `clientRef`. Return 201 on create or 200 on replay. |
| `GET /depositions/{id}`         | Read the authorized pickup and current challenge or final result for its agent.                                                                                  |
| `POST /depositions/{id}/verify` | Check the six-digit OTP for the challenge ID and current attempts version. Finalize the authorized debit at most once and return the current state.              |
| `POST /depositions/{id}/resend` | Replace the challenge for the current challenge ID. Maintain the attempt budget and enforce a cooldown and send limit.                                           |

The BFF verifies fresh TPIN on every initiation or replay. Core owns SMS and binds
the challenge to the immutable authorization for that agent, employee and total.
TPIN stays in the BFF. OTP confirmation completes that authorization. A stale
answer returns the current state without consuming another attempt. The simulator
allows three attempts across two resends, with a 30-second cooldown and five-minute
OTP life within a 15-minute authorization. OTP exhaustion or final expiry requires
a fresh authorization. The simulator uses fixture employee codes and simulates SMS
locally. Default quote config is ₹1–₹5,000, zero fee.

The simulator checks spendable balance under the wallet lock at confirmation and
posts the debit and final status atomically. Successful pickups enter the existing
CMS list with `kind: "cash_pickup"` and appear in the ledger as “Cash pickup”.
When initialization times out, the BFF finds the authorization via its stored
Core client reference. The simulator uses `clientRef` as the deposition ID.
Provider SMS failure must reach the API with a localized, actionable error.

**Questions for the Java team**

Confirm configured production limits and fees, the employee directory and SMS
delivery failure codes, and support lookup by the BFF client reference. Confirm
whether a wallet hold is required while the employee OTP is outstanding.

### Biller collections

Draft `1.0.0-draft.17` adds six agent-scoped operations under `/v1/agents/{agentId}/cms`.

| Operation           | Method and path      | Purpose                                                                                                                                  |
| ------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `listCmsBillers`    | `GET /billers`       | List billers and their required or optional input fields with format and length constraints.                                             |
| `fetchCmsReference` | `POST /fetch`        | Resolve the submitted field map and return customer reference, optional customer name and due date, amount rule and expiring `fetchRef`. |
| `quoteCmsPayment`   | `POST /quote`        | Validate the amount for this `fetchRef` and return the fee, total wallet debit and expiry.                                               |
| `payCms`            | `POST /payments`     | Submit `fetchRef`, `amount`, `expectedTotal` and matching `clientRef` / `Idempotency-Key`.                                               |
| `getCmsPayment`     | `GET /payments/{id}` | Return the latest payment status for the agent.                                                                                          |
| `listCmsPayments`   | `GET /payments`      | Page the agent's payment history by inclusive IST dates (up to 31 days) and optional status.                                             |

Input keys match field IDs from the selected biller. Values are strings, so leading
zeros survive. Trim surrounding whitespace and omit blank optional fields. Formats
are ASCII digits, ASCII letters and digits, or a ten-digit Indian mobile starting
with 6–9. Core validates all fields against its catalogue and rejects unknown keys.
Send customer values in the fetch body. Keep them out of logs and audit data.

A fixed due requires the exact amount. For a range, the agent enters the collected
amount within the inclusive bounds. The agent collects the principal in cash, and
Core debits the wallet for principal plus the quoted fee. Core revalidates the
quote on submit. A new payment consumes its agent-scoped fetch reference. Identical
replays return the same payment and latest status, even after expiry. Changed
agent, amount, expected total or fetch reference on the same clientRef conflicts.
Create returns 201 and an identical replay returns 200. A pending debit holds the
total until success. A failed payment posts no debit. Successful rows contain the
provider reference and completion time for the invoice. CMS history holds these
payments. The wallet statement records the debit under “Cash collection”.

| Code                      | HTTP | Example                                                                      |
| ------------------------- | ---: | ---------------------------------------------------------------------------- |
| `CMS_BILLER_NOT_FOUND`    |  404 | Fetch with an unknown biller ID.                                             |
| `CMS_REFERENCE_NOT_FOUND` |  404 | The biller has no matching reference.                                        |
| `CMS_AMOUNT_MISMATCH`     |  422 | Quote a different amount for a fixed due, or submit a changed total.         |
| `QUOTE_INVALID`           |  422 | Use an expired, unissued, other agent's or already consumed fetch reference. |
| `CMS_ALREADY_PAID`        |  409 | Try to collect the same fixed due twice.                                     |
| `CMS_PAYMENT_IN_PROGRESS` |  409 | Try again for a reference with a pending payment.                            |
| `IDEMPOTENCY_CONFLICT`    |  409 | Replay a clientRef with a different amount.                                  |
| `CMS_PAYMENT_NOT_FOUND`   |  404 | Look up an unknown or other agent's payment ID.                              |
| `VALIDATION_ERROR`        |  422 | Omit a required field or supply an invalid date range.                       |

Simulator inputs use fictional billers. Example Finance requires a loan reference
and registered mobile. Its fixed due is 125000 paise with a 500 paise fee. Example
Company requires a mobile and accepts 100–100000 paise with a 200 paise fee. Fetch
references last five minutes. A fixed due is payable once across agents. A company
reference can be used again with a fresh fetch after the previous payment settles.

| Reference suffix | Simulator outcome                                |
| ---------------- | ------------------------------------------------ |
| Other            | Success with a funded wallet.                    |
| 01               | Failed with `PARTNER_DECLINED`.                  |
| 02               | Pending, then success after about eight seconds. |
| 03               | Fetch returns `CMS_REFERENCE_NOT_FOUND`.         |
| 04               | Quote or pay returns `CMS_AMOUNT_MISMATCH`.      |

With a valid request and insufficient available balance, create records a failed
payment with `INSUFFICIENT_BALANCE`.

## Network transfers

Draft `1.0.0-draft.18` adds eight agent-scoped operations under `/v1/agents/{agentId}/network`.
They cover credit to the FOS network, inter-network transfers and agent consent. A sender is an
agent with a FOS sub-agent manager record (BFF role `distributor`); the members are its
sub-agents. Core returns `NETWORK_NOT_SENDER` (403) to any other agent on sending operations.

| Operation                   | Method and path         | Purpose                                                                                                                    |
| --------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `listNetworkMembers`        | `POST /members/search`  | Page direct members with status, credit consent, reversal consent and available balance in paise.                          |
| `lookupNetworkRecipient`    | `POST /lookup`          | Confirm an agent in another network by agent ID or mobile. The response never discloses consent (always `false`).          |
| `quoteNetworkTransfer`      | `POST /quote`           | Validate recipient, kind (`credit`, `inter_network` or `reversal`) and amount. Return fee, total debit, limits and expiry. |
| `createNetworkTransfer`     | `POST /transfers`       | Submit `quoteId`, `expectedTotal`, optional remarks and matching `clientRef` / `Idempotency-Key`.                          |
| `createNetworkReversal`     | `POST /reversals`       | Submit a reversal quote with the same fields and idempotency rules as a transfer.                                          |
| `listNetworkTransfers`      | `GET /transfers`        | Page transfers the agent sent or received by inclusive IST dates (up to 31 days), kind and direction.                      |
| `getNetworkTransfer`        | `GET /transfers/{id}`   | Return the latest status for the sender or the receiver.                                                                   |
| `getNetworkConsent`         | `GET /consent`          | Return credit consent and reversal consent for the current manager, with separate terms and versions.                      |
| `setNetworkConsent`         | `PUT /consent`          | Accept or withdraw consent for the named manager and terms version. Repeating a value changes nothing.                     |
| `setNetworkReversalConsent` | `PUT /reversal-consent` | Accept or withdraw reversal consent for the current manager and reversal terms version.                                    |

A credit goes to a member of the sender's own network and needs consent to the current terms
version. An inter-network transfer goes to an agent that is not a member and not the sender.
Each quote is single-use and expires. A successful transfer debits the sender by amount plus fee
and credits the receiver by the amount in one ledger transaction, so both appear in statements
as "Credit to network" or "Inter-network transfer". A pending transfer holds the sender's total
until it resolves. A failed transfer posts nothing and is visible to the sender only. A replay
of the same `clientRef` and body returns the same transfer (201 on create, 200 on replay).
Changing the quote, total or remarks on the same `clientRef` conflicts.

A reversal debits the active direct member and credits the distributor. The distributor is the
initiator and sees the reversal as received, including pending and failed status. The member sees
successful reversals as sent. The simulator charges zero fee, accepts whole rupees within the
same per-transfer limits as credit, and accepts optional remarks of up to 30 Latin letters,
digits or spaces. The submit locks the member row, rechecks the manager and reversal consent,
and locks both wallets in ID order. A pending reversal holds the amount in the member's wallet.
Use the same status and client-reference reads as transfers. Successful reversals appear in the
history filter `kind=reversal` and statements as “Network reversal”.

Credit consent does not authorize a reversal. The BFF verifies an SMS OTP before setting
reversal consent to accepted. Core receives the manager, terms version and consent decision.
The BFF verifies the distributor's fresh six-digit TPIN on every reversal submit, including
retries. Neither credential is sent to Core.

Simulator rules: credit fee 0, inter-network fee ₹2; minimum ₹1; the maximum is the lower of
₹5,000 and the sender's manager limit. A recipient mobile ending `01` or an amount of ₹99.01
fails with `PARTNER_DECLINED`; ending `02` or ₹99.02 is pending, then succeeds after 8 seconds.
A balance below the total fails with `INSUFFICIENT_BALANCE` for a transfer or
`NETWORK_MEMBER_BALANCE_INSUFFICIENT` for a reversal. Failed operations post no ledger entries.

| Code                             | HTTP | Example                                                              |
| -------------------------------- | ---: | -------------------------------------------------------------------- |
| `NETWORK_NOT_SENDER`             |  403 | Call a sending operation for an agent without sub-agents.            |
| `NETWORK_RECIPIENT_NOT_FOUND`    |  404 | Unknown agent, the sender itself, or the wrong network for the kind. |
| `NETWORK_RECIPIENT_INACTIVE`     |  409 | Quote to an inactive or pending agent.                               |
| `NETWORK_NOT_CONSENTED`          |  409 | Quote a credit to a member that has not accepted.                    |
| `NETWORK_NOT_DIRECT_MEMBER`      |  404 | A reversal targets an agent outside the direct downline.             |
| `NETWORK_REVERSAL_NOT_CONSENTED` |  409 | The direct member has not accepted the current reversal terms.       |
| `NETWORK_LIMIT_EXCEEDED`         |  422 | Quote below the minimum or above the limit.                          |
| `QUOTE_INVALID`                  |  422 | Use an expired, unissued, other agent's or used quote.               |
| `IDEMPOTENCY_CONFLICT`           |  409 | Replay a clientRef with a different quote, total or remarks.         |
| `NETWORK_TRANSFER_NOT_FOUND`     |  404 | Read an unknown or other agent's transfer.                           |
| `NETWORK_CONSENT_CHANGED`        |  409 | Consent for a manager or terms version that is no longer current.    |
| `VALIDATION_ERROR`               |  422 | Omit a required field or supply an invalid date range.               |

## Questions for the Java team

Can Java Core populate `problem.reason` with a stable identifier at each throw site?

1. Which certificate authorities, identities and rotation process will we use for mTLS?
2. Are callbacks or webhooks available in addition to the change feed?
3. Can Core guarantee feed retention, commit ordering and at-least-once delivery?
4. How will deadline enforcement handle clock skew and concurrent creates?
5. Does draft.12 cover the required charges and commission fields, including
   effective-dated plans, slabs, GST and TDS?
6. Who creates and manages agent wallets (plan item 25)?
7. What reversal notification latency can Core guarantee?
8. Who owns per-transaction and daily limits, and how are they configured?
9. What language should statement narration use?
10. Is the 93-day maximum statement window acceptable?
11. Can Core reject unknown agents with 404?
12. Can the BFF service identity call the decision endpoint on behalf of an authorized
    back-office administrator for approvals and rejections, and on behalf of the agent for cancellation?
13. How will Core post and audit the separate adjustment for a wrongly approved credit?
14. Should recharge plan-amount mismatch use a dedicated reason code in place of `PARTNER_DECLINED`?

15. Should BBPS amount-rule violations use a dedicated `AMOUNT_NOT_ALLOWED` reason code in place of `PARTNER_DECLINED`?

16. BC: what are the real monthly limits per sender (with and without KYC), any
    per-transfer or per-beneficiary limits, and how is `used` counted?
17. BC: what is the real customer fee schedule for IMPS and NEFT and for penny-drop
    verification, and is it per amount slab?
18. BC: which e-KYC provider and Aadhaar flow does Core use, how long do OTPs live, and
    how many wrong OTP tries are allowed before a sender or KYC request is locked?
19. BC: can Core accept the PID block exactly as the RD-service device returns it, and
    which `deviceInfo` fields are mandatory for the provider?
20. BC: is a `verify` quote needed (a `quoteRef` on verify details), and can Core guarantee
    that an unknown, expired or used `quoteRef` never creates a transaction?
21. AePS: what is the authoritative source for the bank IIN list and how often does it change?
22. AePS: does the partner's agent authentication expire at IST midnight, and can it be revoked earlier?
23. AePS: what are the minimum, maximum and daily cash-withdrawal limits?
24. AePS: what is the commission schedule, and how will Core post and reverse commission?
25. BC: can Core issue a single-use, 30-minute reference for verification by account and
    atomically consume it with a verified add or upgrade? Can it return 422
    `VERIFICATION_INVALID` for unknown, expired, used or mismatched references?
26. What are the real settlement fees for penny drop, IMPS and NEFT? How does Core
    calculate, round, post and reverse GST?
27. What are the real settlement limits per payout, per mode and per agent per IST day?
28. Can two agents register the same bank account?
29. How long is the cooldown before a newly added account can receive payouts?
30. Which provider performs penny-drop verification?
31. Can one original transaction have multiple or partial refunds? Which reference
    is stable across pending, posting and reversal, and which event sets `requestedAt`?
32. How should earnings account for a commission clawback posted in a later IST
    period, and does Core report posting date or payment completion date?
33. Devices: who owns the catalogue, pricing, GST and deposit rules, and can stock or
    availability change between the catalogue read and the booking?
34. Devices: may an agent cancel a booked order before dispatch, and how does Core
    return the money (`cancelled` then `refunded`)?
35. Devices: which courier and tracking provider feeds dispatch and delivery, and what
    delivery address validation (serviceable PIN codes) does Core apply?
36. Devices: is a booked order a normal wallet debit, or is the subscription billed separately?
37. KYC: which identity provider and partner banks does Core call, and does one eKYC
    cover every partner or must each partner bank be completed separately?
38. KYC: what is the real re-KYC period, and does Core move the status to `rekyc_due`
    on its own?
39. KYC: how does Core decide that an agent manages partners (role, hierarchy), and what
    does a distributor do to continue a partner's KYC (the portal only lists them)?
40. KYC: what are the real OTP limits, expiry and cooldown, and are they per session
    or per Aadhaar number?
41. KYC record: how long does Core keep onboarding documents, who may view them, and
    must each view be logged on the Core side as well?
42. KYC record: which document types and captured-data sections exist per partner bank,
    and can Core add types without a contract change (the portals render any type)?
43. KYC record: which values does Core mask (Aadhaar, PAN, bank account, mobile) and how,
    and is the maximum of 5 MiB per file acceptable for scans and photos?
44. Sub-agents: is `limit` (legacy `increaseLimit`) a per-transaction limit, a daily limit,
    or an increment on the current one? The draft caps it at the manager's own limit.
45. Sub-agents: a new sub-agent starts `pending` with no services and limit 0. Which
    onboarding step activates it, and does Core own that transition?
46. Sub-agents: which services may a manager delegate? The draft assumes the manager's own
    enabled services.
47. Sub-agents: should Core derive "manager" from the agent's role or hierarchy? The
    simulator keeps an explicit manager record.
48. Sub-agents: what are the real state list and PIN-to-state validation rules?
49. Sub-agents: are sub-agent mobile numbers unique across the platform or per manager?
    The simulator treats them as globally unique.
50. Sub-agents: does Core notify the sub-agent (SMS) on create, status or service changes?
51. UPI QR: which limits apply (per transaction, per customer, daily per agent) and are the
    simulator's Rs 100 to Rs 5,000 in Rs 100 steps and Rs 50,000 per day right?
52. UPI QR: who pays the fee and how is it split between the customer, the platform and the
    agent? The draft adds the fee to the QR amount and pays commission on top of the credit.
53. UPI QR: a payment arriving after the QR expired: does Core refund the customer
    (`late_refunded`) or credit the agent (`late_credited`), and after how long?
54. UPI QR: a payment that arrives for a cancelled QR: refund automatically? Which status?
55. UPI QR: how long is a QR valid (the legacy flow shows 60 seconds plus a 30 second wait)
    and can the validity differ per agent?
56. UPI QR: does Core expose a webhook or the change feed for collection status, or should the
    BFF keep polling `getUpiCollection` every few seconds?
57. UPI QR: is a customer consent record (text version, timestamp) stored by Core, and does
    the legacy one-time agent consent still apply?
58. UPI QR: are collections reported with the other services in the agent statement, refunds
    and commission reports, and under which service code?
59. PG: which licensed gateway partners, customer categories and payment methods are
    available, and which BIN prefixes, card networks and types can be priced?
60. PG: what are the per-transaction and daily limits, effective-dated fees, tax
    treatment and rounding rules for card and net banking collections?
61. PG: how do direct bank settlements and wallet credits post, when are they final,
    and how should late payments, refunds and chargebacks appear in statements?
62. PG: what beneficiary limit, account verification, cooling-off period, OTP destination,
    resend limits and activation rules should Core enforce?
63. PG: which hosted origin and signed callback or return parameters are available,
    what is session validity, and how does Core reconcile a customer closing the tab?
64. PG: which legal invoice and reconciliation identifiers are required, and what
    beneficiary data may invoices and reports show?
65. Insurance renewals: which provider owns the agent’s renewal report, and which products, due dates and statuses does it return?
66. LIC: what input fields are required to verify the policyholder, and does any provider require a customer OTP?
67. LIC: what are the quote lifetime, fees, taxes, rounding and agent limits for premium payments?
68. LIC: how is the premium cycle identified for duplicate prevention across agents, and how does Core resolve late success or reversals?
69. LIC: which provider references and statement fields are required for invoices and reconciliation?
70. CMS: which billers launch first, and what field definitions and validation rules should Core publish for each?
71. CMS: which billers require customer OTP, and how should Core issue and verify it alongside agent TPIN?
72. CMS: how are fixed due cycles and repeatable collections uniquely identified for duplicate prevention across agents?
73. CMS: what are the real amount limits, fee and tax rules, quote lifetime and settlement schedules per biller?
74. CMS: how does Core handle late outcomes, reversals and reconciliation, and which references must appear on invoices and statements?
75. CMS: does the hosted Fingpay flow require device or biometric authentication, and is it part of the AePS scope or a separate partner integration?
76. Network transfers: which agent roles may send credit or inter-network transfers, and how does Core define a distributor's network membership and manager hierarchy?
77. Network transfers: what are the real limits, fees and taxes, quote lifetime and daily caps for credit and inter-network transfers, and who bears the fee?
78. Network credit consent: what is the legally required wording, versioning and audit evidence, and may a sender credit an agent that has not consented in any case?
79. Network transfers: how does Core post the sender debit and receiver credit atomically, handle pending, late outcomes and reversals, and which references must appear on invoices and statements?
    For member reversals, confirm the production fee, per-transaction and daily limits, and the final versioned consent wording.
80. Inter-network lookup: which receiver details may Core disclose to the sender before confirming, and what abuse or velocity limits apply to lookups?
81. DMT: does Core split amounts above the per-transfer cap into several transfers under one TPIN, and how are the parts, their UTRs and partial outcomes reported?
82. DMT: may the portal show the agent's commission per transfer before and after success, and from which Core field?
83. KYC reviews: which onboarding and re-KYC events create a review, and how does Core
    coordinate an open review with agent eKYC sessions or concurrent submissions?
84. KYC reviews: which reason codes and document type keys should Core publish, and
    which document types are required for each submission?
85. KYC reviews: what access, retention and audit rules apply to review snapshots,
    file reads and staff actor references, and how long should write replays last?
86. Onboarding: when does Core allocate an agent ID, and how should it deduplicate
    applicant mobile and PAN across active applications, existing agents and re-KYC?
87. Onboarding evidence: which document types, sections, declarations and signing
    requirements apply to agents, distributors and re-KYC, including imported reviews?
88. Partner checks: which PAN and bank name-match algorithms, score thresholds and
    consent wording should Core use, and which postal, IFSC and GSTIN directories
    are authoritative?
89. Onboarding hosted flows: which exact wallet and eSign origins and callback
    authentication apply per environment, what are the attempt lifetimes, and how
    should Core handle partner expiry, late callbacks and cancellation?
90. Onboarding agreements and files: how are terms versions, issued and signed PDF
    bytes, retention, encryption, access audit and evidence deletion governed?
91. Onboarding OTP, OCR and writes: what are the partner attempt limits, retry windows,
    response fields and idempotency receipt retention periods?
92. Staff profile corrections: which captured field keys should Core use for imported
    records, and how should staff correct records that predate review history?
93. Correction evidence and audit: what retention and access rules apply to the source
    snapshot, replacement files, reason text and idempotency receipts?
94. Correction policy: confirm the reason catalogue and which partner services or
    entitlements should observe `in_progress` until the new review is decided.
95. KYC decision feed: confirm cursor retention, how an expired cursor is recovered,
    whether pre-feed decisions need a backfill, and which Core directory supplies
    the stable distributor UUID and agent type for each review.
96. Re-KYC agreements: which Core records identify reusable agreements for imported
    or staff-created reviews, and how does Core link the original consent metadata
    and exclude rejected or superseded versions?
97. Sandbox test hooks: would Core consider an optional sandbox-only test-hook
    convention (for example `/v1/sandbox/...` mirroring our `/_sim/*` controls,
    disabled outside sandbox) so conformance and integration suites can trigger
    non-`/v1` state transitions without manual intervention? Four flows lack a
    public `/v1` trigger:
    - Hosted browser flows (`createPgSession`, `startOnboardingWallet`, `startOnboardingEsign`): completing, failing, or cancelling a pending `redirectUrl` attempt.
    - UPI customer payment triggers: settling, failing, expiring, or late-paying a pending `createUpiCollection` QR.
    - Sub-agent activation & distributor setup: promoting an agent to distributor/manager and activating a `pending` `createSubAgent` record.
    - Device fulfilment transitions: advancing a `createDeviceBooking` order through `dispatched`, `delivered`, `cancelled`, and `refunded`.
98. Standalone `by-client-ref` lookups (`draft.32`): Java Core must implement `GET /v1/agents/{agentId}/cms/payments/by-client-ref/{clientRef}`, `GET /v1/agents/{agentId}/insurance/lic/payments/by-client-ref/{clientRef}`, `GET /v1/agents/{agentId}/pg/payments/by-client-ref/{clientRef}`, and `GET /v1/agents/{agentId}/network/transfers/by-client-ref/{clientRef}` (returning 200 with the resource or 404 with the service's `*_NOT_FOUND` code) so the BFF background reconciler can resolve `OUTCOME_UNKNOWN` timeouts safely without re-POSTing.
99. PG destination accounts (owner, 14 Dec 2026): the portal added full destination account number, verified holder name, bank name, IFSC and account type to the PG contract and simulator in draft.36. Java confirmation is still needed that Core can supply these agent-scoped fields for accounts, payouts and their reports. Pre-draft records may lack some destination fields.
100. PG Inter FT pull: confirm that Java Core can return the optional `pull` action context with the same `counterpartyId` accepted by the transfer endpoint and `remainingPaise` after prior pulls, with the original push transfer ID as `reference`.
101. Play Integrity and location check audit (`PI-1`): BFF defines optional header `x-agent-integrity` (`coreHeaders.agentIntegrity`) for money writes. Does Java Core want to store this integrity/location check summary or ignore it? (Simulator currently accepts and ignores it.)
102. KYC review reason catalogue (`ONB-2` slice D, `draft.48`): Core owns the editable KYC review reason catalogue (`code`, `labelEn`, `labelHi`, `status`, `scope`, `version`) with add, label/scope edit, retire and restore operations, and resolves EN/HI labels on decisions and documents. Confirm that Java Core will own this catalogue as the source of truth (refusing unknown or retired codes on new decisions with 422 while preserving labels on historical decisions) and whether any additional reason scopes or audit fields are needed.
103. KYC review `changes` diff block (`ONB-2` slice E, `draft.49`): Core computes and stores `changes` (`sourceReviewId`, `documents`, `removedDocumentTypes`, `fields` paths only) at review creation time against the direct source review for onboarding resubmissions, re-KYC, and staff profile corrections (omitted on initial reviews). Confirm that document equality is decided by SHA-256 content hash of the decoded file bytes (not filename or `documentId`), so an unchanged re-upload is marked `unchanged`. Compare real values, never masked ones: two bank accounts can share their last four digits. The simulator keeps only masked values, so it lists a masked field as changed whenever the applicant entered that section again.
104. KYC review follow-ups (`ONB-2` slice G, `draft.50`): confirm that Java Core (a) includes `previousDecision` on each `unchanged` entry in `changes.documents` (outcome, reasonCode, reasonLabel, remark, field when rejected) and `changes.previousField`, (b) refuses to retire `OTHER` with 422 `KYC_REASON_PROTECTED`, (c) returns 422 `KYC_REASON_UNKNOWN` / `KYC_REASON_RETIRED` / `KYC_REASON_SCOPE_INVALID` when a decision or correction names an unknown, retired, or wrong-scope reason, and (d) refuses a rejection with no rejected document and no case `field`.
105. PG credit-card bill fetch (`PG-1`, `draft.51`): confirm (a) which bill snapshot fields the payment gateway actually requires Core to forward from `fetchRef` at session creation, (b) the `fetchRef` TTL and whether `createPgSession` should reject expired references with 409 `PG_BILL_FETCH_EXPIRED` while preserving idempotent replays after expiry, (c) whether any amount restriction applies against the fetched bill amount, and (d) that omitting both `billerId` and `fetchRef` ("Other") remains supported without a fetch reference.
106. Assisted onboarding (`SALES-13`, `draft.52`): confirm that Java Core accepts optional opaque `assistedByRef` (UUID generated by the BFF) on `POST /v1/onboarding/applications`, stores it immutably on the application, and returns it on `OnboardingApplication` and `KycReviewDetail` (and preserves it on re-KYC reviews if needed) without expecting employee name, code, mobile or lead ID.
107. Assisted correction (`SALES-17`, `draft.53`): confirm that Java Core accepts optional opaque `assistedByRef` on `POST /v1/onboarding/applications/rekyc`, stores it on the new correction application (replacing the source application's `assistedByRef` when provided, or preserving the source application's `assistedByRef` when omitted), and returns it on `OnboardingApplication` and `KycReviewDetail`.
