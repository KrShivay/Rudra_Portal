# Money parity · Core 1.0.0-draft.39

All amounts are integer paise. Both BFF surfaces use the same handlers. The portal uses cookie authentication with its existing CSRF checks and the app uses bearer authentication. The BFF owns fresh six-digit TPIN verification, audit and localized EN/HI messages. Core receives an idempotent client reference and never sees the TPIN.

## DMT

| Method and operation                  | Portal                                           | Bearer app                                           | Core                                                              |
| ------------------------------------- | ------------------------------------------------ | ---------------------------------------------------- | ----------------------------------------------------------------- |
| GET Configuration                     | `/v1/dmt/config`                                 | `/app/dmt/v1/config`                                 | `/v1/dmt/config`                                                  |
| GET Bank master                       | `/v1/dmt/banks`                                  | `/app/dmt/v1/banks`                                  | `/v1/dmt/banks`                                                   |
| POST Register sender                  | `/v1/dmt/senders`                                | `/app/dmt/v1/senders`                                | `/v1/dmt/senders`                                                 |
| POST Quote                            | `/v1/dmt/quote`                                  | `/app/dmt/v1/quote`                                  | `/v1/dmt/quote`                                                   |
| POST Submit once                      | `/v1/transactions`                               | `/app/transactions/v1/transactions`                  | `/v1/transactions`                                                |
| GET Read transaction                  | `/v1/transactions/{id}`                          | `/app/transactions/v1/transactions/{id}`             | Existing find by client reference                                 |
| GET Read chunk and successful receipt | `/v1/dmt/transfers/{clientRef}/chunks/{chunkId}` | `/app/dmt/v1/transfers/{clientRef}/chunks/{chunkId}` | `/v1/agents/{agentId}/dmt/transfers/{clientRef}/chunks/{chunkId}` |

- `SIM_DMT_CONFIG` accepts a JSON object with `splitEnabled`, `chunkAmount` and `requiredSenderFields`. Defaults enable splits of 500,000 paise and allow the existing minimal sender profile. Set the required field list to `["address","dateOfBirth","pincode"]` for the BC11/YesBank registration fixture. The same schema accepts optional values even when the provider does not require them. Date of birth is `YYYY-MM-DD`, pincode is six digits and address uses English characters. The BFF returns field messages for the configured required fields.
- The bank master returns names and four-character IFSC prefixes from the IFSC directory. The IFSC lookup still validates the completed 11-character IFSC.
- A transfer quote adds `split: { chunkCount, chunks: [{ amount, fee }] }` when splitting is on. Existing `fee` and `total` include every chunk. A principal of 1,200,000 paise produces 500,000, 500,000 and 200,000 paise with fees of 5,000, 5,000 and 3,000 respectively. The confirmation amount is 1,213,000 paise.
- Core commits a batch and its reservations atomically using the original client reference. Retries return the existing ids and current outcomes. Split chunks have stable derived ids and references. Each successful chunk posts one debit, each pending debit reserves its own total, and failed chunks neither post nor retain a hold. The quote is consumed once.
- Core exposes `result.chunks`. The BFF projects `dmtChunks` with localized outcome messages. The parent stays pending while any chunk is pending. When all are terminal, at least one success makes the parent successful. A parent with no success fails. Successful chunk reads include the BFF receipt metadata alongside the chunk's own amount, fee, reference and completion time. Batch report totals include the successful principal and fees.
- Beneficiary accounts ending in `73` produce a pending second chunk and a declined third chunk on a three-chunk quote. The second succeeds after three seconds. Explicit simulator scenario rules take precedence. The existing sender and beneficiary OTP fixtures and penny-drop endings remain available.

## AePS

| Method and operation                            | Portal                               | Bearer app                               | Core                                                  |
| ----------------------------------------------- | ------------------------------------ | ---------------------------------------- | ----------------------------------------------------- |
| GET Limits                                      | `/v1/aeps/limits`                    | `/app/aeps/v1/limits`                    | `/v1/aeps/limits`                                     |
| POST Start money intent                         | `/v1/aeps/intents`                   | `/app/aeps/v1/intents`                   | `/v1/aeps/agents/{agentId}/intents`                   |
| POST Send or verify OTP, or complete agent eKYC | `/v1/aeps/intents/{intentId}/proofs` | `/app/aeps/v1/intents/{intentId}/proofs` | `/v1/aeps/agents/{agentId}/intents/{intentId}/proofs` |
| POST Submit                                     | `/v1/transactions`                   | `/app/transactions/v1/transactions`      | `/v1/transactions`                                    |
| GET Status, receipt and eligible handoff        | `/v1/transactions/{id}`              | `/app/transactions/v1/transactions/{id}` | Existing find by client reference and Core changes    |

- `SIM_AEPS_CONFIG` accepts `limits.{minAmount,maxAmount,step,bankSteps}`, `otpBanks`, `agentCaptureBanks` and `ekycBanks`. Defaults are 10,000 to 1,000,000 with a 5,000-paise step and a 10,000-paise step for bank `900002`. Cash Deposit debits the agent wallet and returns the customer's fictional post-deposit balance. Cash Withdrawal and Aadhaar Pay credit the agent.
- Starting an intent takes the kind, bank IIN, customer mobile and amount. Core returns `customerOtpRequired`, `perTxn2faRequired`, `ekycRequired`, the expiry and `intentId`. It binds the intent to the agent, kind, amount, bank and mobile. The final submit still supplies consent and a customer biometric capture. An accepted new transaction consumes the intent. The idempotent replay reuses the transaction without consuming another intent.
- Proof actions are `send_otp`, `verify_otp` with `otp`, and `ekyc` with the agent capture. Simulated SMS uses `123456` for the ten-minute intent and permits five invalid entries. Duplicate sends reuse the current challenge. OTP is conditional for Cash Withdrawal and Aadhaar Pay at banks `900002` and `900004`.
- Per-transaction agent fingerprint capture is required for money intents at `900003` and `900004`. Submit it as `details.agentCapture`, separately from the customer capture. Daily agent authentication remains a separate requirement. At `900004`, the one Core-driven agent eKYC is completed by biometric proof. Subsequent intents for that agent omit the requirement. The simulator accepts an agent capture with `qScore` of 40 or higher. Optional `deviceInfo.profile` accepts `mantra-l1` and `startek-l1`. Aadhaar and PID are excluded from persistence, audits and responses.
- Provider-declined Cash Withdrawal outcomes carry `handoff: { service: "upi_cash_withdrawal", amount }`. The hint carries no biometric or customer identifiers. The client opens the UPI form and fills the amount. UPI cash withdrawal still applies its own limit and requires customer consent and fresh TPIN.

## UPI

| Method and operation           | Portal                           | Bearer app                           | Core                                              |
| ------------------------------ | -------------------------------- | ------------------------------------ | ------------------------------------------------- |
| GET Merchant QR limits and fee | `/v1/upi/dynamic-qr/limits`      | `/app/upi/v1/dynamic-qr/limits`      | `/v1/agents/{agentId}/upi/dynamic-qr/limits`      |
| POST Create merchant QR        | `/v1/upi/dynamic-qr`             | `/app/upi/v1/dynamic-qr`             | `/v1/agents/{agentId}/upi/dynamic-qr`             |
| GET Merchant QR status         | `/v1/upi/dynamic-qr/{id}`        | `/app/upi/v1/dynamic-qr/{id}`        | `/v1/agents/{agentId}/upi/dynamic-qr/{id}`        |
| GET Merchant QR report         | `/v1/upi/dynamic-qr?from=…&to=…` | `/app/upi/v1/dynamic-qr?from=…&to=…` | `/v1/agents/{agentId}/upi/dynamic-qr?from=…&to=…` |
| POST Create QR cash withdrawal | `/v1/upi/collections`            | `/app/upi/v1/collections`            | Existing `/v1/agents/{agentId}/upi/collections`   |

- `SIM_DYNAMIC_QR_CONFIG` accepts `minAmount`, `maxAmount`, `step`, `fee` and `qrValiditySeconds`. Defaults are 10,000 to 1,000,000 paise, steps of 100 paise, a flat 500-paise fee and 120-second validity.
- Create supplies amount and the displayed payable amount `amount + fee`, a fresh TPIN and an idempotency key. Core creates a new QR once per client reference. The customer's mobile is absent. On success, the simulator credits the merchant's principal once. Retry a terminal outcome using a new key for a new QR. After an uncertain submission, reuse the original key and fresh TPIN.
- Use the existing UPI status polling and standalone reconciliation model. The simulator auto-pays after eight seconds by default. The existing UPI scenario and pay fixtures also operate on merchant QRs. The merchant report and combined UPI report include successful rows. Combined rows carry `kind: "dynamic_qr"` so clients can select the matching status and invoice route.
- QR cash withdrawal now rejects creates and replays without a fresh TPIN at the BFF. Core cash-withdrawal requests and responses retain their existing shape.

## Open Java questions

- Confirm production DMT sender fields, split rules, fee per tranche, partner limits, idempotency retention, chunk ordering, refund references and reconciliation when some chunks reverse after partial success.
- Confirm Cash Deposit liability, available bank step policy, which transactions need OTP and agent biometric proof, eKYC evidence expiry and provider identity binding, OTP resend limits, and which bank declines are eligible for UPI handoff.
- Confirm the merchant QR fee payer, settlement ledger accounts, verified payment event, polling latency, late payment policy and whether the provider can invalidate an old unpaid QR when a replacement is issued. Confirm Core supports reconciliation by merchant QR client reference.
