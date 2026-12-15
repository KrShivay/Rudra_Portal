# BBPS draft.30

| Legacy EnKash feature                                           | v2 BBPS before draft.30                                                  | Action                                                                                                                                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Categories, billers, dynamic biller fields, fetch and quick pay | Provider-neutral catalogue, fetch and exact, partial or any amount rules | Keep the existing routes and amount rules.                                                                                                                                            |
| Service fee and debit total before paying                       | Bill principal only                                                      | Ask Core for a quote before TPIN and use its total for the wallet debit.                                                                                                              |
| Sender details                                                  | No payer step                                                            | Collect payer details only when the quote requires them. The legacy sender modal and form exist in the source, but the active payment path does not submit them.                      |
| `getCardDetails`                                                | No card metadata                                                         | The active legacy lookup filled biller-required customer name/email. Perform that enrichment in Core during fetch and return only safe card metadata alongside the usual bill fields. |
| `OtpDialog`                                                     | TPIN on every money submit                                               | The dialog submits a TPIN with bill pay. Keep the existing TPIN flow.                                                                                                                 |
| Transaction history and slip                                    | Today, Reports, invoice and transaction recovery                         | Add the bill amount, convenience fee and total to the existing views.                                                                                                                 |
| Partner headers, checksum and fingerprint                       | Provider-neutral BFF and web                                             | Leave partner integration in Core.                                                                                                                                                    |

## Wire changes

- `POST /v1/bbps/payments/quote` takes `agentId`, `billerId`, `params`, optional
  `fetchRef` and `billAmount` in paise. Core returns a `quoteRef`, `billAmount`,
  `fee`, `total`, `payerRequired` and `expiresAt`. The BFF uses the session's agent
  ID and stores only the quote, the validated bill snapshot and a hash of its binding.
- For a new `POST /v1/transactions` BBPS request, use the same biller parameters and
  fetch reference, add `quoteRef`, and set `amount` to `total`. Core validates the
  quote before a debit and honors it until expiry. Idempotent replays return the
  original result even after expiry. Successful results include `billAmount` and
  `fee`. Previously recorded results can omit these fields.
- A required payer includes a name, mobile number, DOB, gender, an English address
  with pincode and post office, and an ID document type and number. The BFF passes
  these details to Core over the private transport. Its idempotency fingerprint
  covers the payment intent and its receipts store only the masked document
  suffix. The simulator keeps request hashes and quoted amounts, with no payer data.
- Card fetch can include `card: { last4, network }`. The simulator's Cedar Card
  biller uses a fictional card account reference. Core should resolve any required
  cardholder or contact information internally.

## Simulator fixtures

- Electricity fee is 500 paise below a bill amount of 50,000 paise, and 700 paise
  at or above it. Gas is 200 paise, credit card is 1,000 paise, and water and
  broadband are fee-free. A bill amount of 50,000 paise or more requires payer details.
- The quote expires in five minutes or when the referenced bill expires, whichever
  comes first. The existing cap of 100,000,000 paise applies to the total debit.
- A mismatched quote, changed amount or missing required payer fails without a debit.
  A successful debit and reversal cover the quoted total. An accepted pending attempt
  continues through the regular status feed.

## Questions for Java and the owner

- What are the production fees, payer thresholds and document types by biller?
  The draft supports PAN, passport, voter ID and driving licence, and uses fictional
  fee and threshold fixtures.
- Which card billers can accept a safe account reference, and who supplies any
  partner-required cardholder name or email? The draft routes enrichment through
  Core and sends only a card network and last four digits to the portal.
- Should Core expose distinct reason codes for an expired quote and a missing payer?
  The draft keeps Core's existing BBPS decline code and gives BFF clients field errors.
- Which ledger accounts receive the bill principal and fee, and when is the fee
  refundable? The simulator holds, debits and reverses the full quoted total
  using the existing BBPS ledger path.
