# PG wallet transfers (draft 37)

Core operations use `/v1/agents/{agentId}/pg`. Portal and app suffixes match
Core under `/v1/pg` and `/app/pg/v1`. The BFF checks a fresh six-digit TPIN on
every financial submission and passes the UUID idempotency key as `clientRef`.
Never transmit the TPIN to Core. Core checks ownership and limits at posting.

| Suffix                                                                                | Purpose                                                                                     |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /transfer-config`                                                                | Amount limits and steps, rates in basis points, penny-drop charges in paise                 |
| `POST /imps/senders/lookup`, `POST /imps/senders`                                     | Look up or register a sender, separately for each service                                   |
| `POST /imps/pincode`                                                                  | Look up postal geography in the simulated directory                                         |
| `POST /imps/otp`, `POST /imps/otp/verify`                                             | View-access or transaction OTP, scoped to the service and mobile                            |
| `GET /imps/banks`, `POST /imps/penny-drop/quote`                                      | Bank directory and fee                                                                      |
| `POST /imps/penny-drop`, `POST /imps/beneficiaries`, `PUT /imps/beneficiaries/status` | Charge once, show verified name, confirm, deactivate                                        |
| `POST /imps/quote`, `POST /imps/transfers`                                            | Quote with remaining IST daily limit, and post IMPS with the consumed transaction OTP proof |
| `GET /imps/transfers`, `GET /imps/transfers/{id}`                                     | Last five successes by service, and owned success or failure receipt                        |
| `POST /intra-ft/recipient`, `POST /intra-ft/quote`, `POST /intra-ft/transfers`        | Find recipient, quote net transfer, submit                                                  |
| `GET /inter-ft/agents`, `POST /inter-ft/agents/search`, `POST /inter-ft/transfers`    | Mapped agents and balances, push and pull                                                   |
| `POST /add-funds/sessions`, `GET /add-funds/sessions/{id}`                            | Hosted gateway checkout and status                                                          |

The IMPS service codes are `SENDER_TRANSFER` and `VENDOR_TRANSFER`. A sender
known to another agent returns only an OTP-required state until access is granted.
After view OTP verification, repeat lookup to fetch the profile, available limit and
the agent’s own beneficiaries. The simulator retains the document suffix only and
uses a shared postal directory. It accepts 123456 for the customer or view challenge
and 654321 for the merchant challenge.
A payment challenge binds the beneficiary, amount, nickname, accepted charges and
OTP audience. Replay of an identical committed transfer does not consume another
OTP. The transfer response includes a receipt for a provider decline. Neither a
decline nor an unverified or inactive beneficiary can produce a wallet debit.
DMP and vendor share one successful report with a service filter.

Intra FT separately rounds fixed and custom charges to paise, then subtracts
both from the entered amount. The net amount is the amount debited from one PG
wallet and credited to the other. Custom charges are supplied as basis points
(20 means 0.20%). Inter FT push is bounded by the submitter's balance.
Pull-any debits a sub-agent of the submitting parent and is bounded by the sub-agent’s balance. Pull references the original
push ID and additionally caps the amount at the unrecovered principal.
Inter FT uses whole rupees by default. Cap enforcement and posting are atomic.

A confirmed hosted top-up credits the PG wallet once. The return route reads
the `topUpId` query parameter and fetches status before displaying an outcome.

PG credit uses the existing Core credit create and decision flow with
`details.wallet: "pg"`. An omitted wallet continues to select the main wallet.
The PG BFF provides `/credit/accounts`, `/credit/slips`, `/credit/requests` and
`/credit/requests/{id}` using the same bank directory, deposit window,
slip ownership, duplicate UTR and decision handling as main-wallet credit.
Only approved PG credits appear in the PG Credit Request Report.

`SIM_PG_TRANSFER_CONFIG` can override all values returned by `GET /transfer-config`.
The simulator fixture uses INR paise throughout. A verified beneficiary account
ending in 01 generates a declined IMPS receipt without a balance change.
An account ending in 00 fails penny-drop. The hosted simulator confirms top-ups
on POST and supports expiry if the checkout remains unpaid.
