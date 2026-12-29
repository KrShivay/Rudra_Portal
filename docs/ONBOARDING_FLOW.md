# Onboarding flow (approved)

Proposed step flow for the rebuilt Android onboarding SDK, derived from the A0 inventory of the legacy SDK and the owner decisions of 23 November 2026 in [KYC and onboarding](KYC_ONBOARDING.md). The BFF returns the current step and the allowed next steps, so this order lives in the contract, not hard-coded in the app. Steps marked _deferred_ are out of the first release. Owner approved this flow on 23 November 2026.

## New agent

```mermaid
flowchart TD
  L[Host app launches SDK<br/>typed contract or legacy adapter] --> G[Get started<br/>language EN / HI]
  G -->|New application| S[Mobile + PAN]
  G -->|Continue an application| RS[Mobile or PAN]
  RS --> O[Mobile OTP]
  S --> O
  O -->|existing application| R{{Resume at first<br/>incomplete step}}
  O -->|new| E[Email OTP]
  R --> E
  E --> T[Agent type]
  T --> P[PAN check<br/>name from Core]
  P -->|name mismatch| ND[Name declaration]
  P --> PD[Personal details]
  ND --> PD
  PD --> A{Aadhaar method}
  A --> AO[Online OTP eKYC]
  A --> AW[Hosted identity wallet]
  AO --> AD[Address<br/>prefilled from Aadhaar; pincode → state, district, tehsil]
  AW --> AD
  AD --> DC[Declarations<br/>PEP, self-declaration]
  DC --> B[Business details<br/>shop, category, GSTIN optional]
  B --> DOC[Documents and photos<br/>business proof, shop photo, selfie with store]
  DOC --> BK{Bank account}
  BK --> BM[Enter account + IFSC lookup]
  BK --> BC[Cheque or passbook photo<br/>fields read by Core]
  BM --> PN[Penny drop]
  BC --> PN
  PN -->|name matches| RV[Review all steps]
  PN -->|name mismatch| MM[Mismatch: accept with consent<br/>or change account]
  MM --> RV
  RV --> SB[Accept terms<br/>consent checkbox]
  SB --> ES[eSign agreement<br/>hosted eSign, signed PDF kept]
  ES -->|signed| AR[Application received<br/>KYC review in the KYC portal]
  ES -->|failed or cancelled| SB
  AR --> RES[Return to host: Pending]
  BS[Bank statement provider]:::deferred
  PY[Onboarding payment]:::deferred
  classDef deferred stroke-dasharray: 4 4,color:#888
```

## Re-KYC (existing agent)

```mermaid
flowchart TD
  L2[Host launches re-KYC<br/>with a re-KYC reference] --> RQ[Requirements<br/>sections and documents to correct, with reasons]
  RQ --> UP[Correct only the listed sections<br/>and re-capture listed documents]
  UP --> RV2[Review changes]
  RV2 --> SG{Signed agreement on file?}
  SG -->|Yes, reuse agreement and consent| SB2[Submit]
  SG -->|No| TC2[Accept terms<br/>consent checkbox]
  TC2 --> ES2[eSign agreement<br/>hosted eSign, signed PDF kept]
  ES2 -->|signed| SB2
  ES2 -->|failed or cancelled| TC2
  SB2 --> NR[New KYC review in the KYC portal]
  NR --> RES2[Return to host: Pending]
```

## Rules that apply to every step

- Every step saves to the BFF when the agent continues, so the app can be closed and resumed on the same or another device after mobile OTP (new applications can reopen via "Continue an application" with mobile number or PAN; bindings created before migration 0037 resume by mobile only; re-KYC can launch by mobile without a review ID). No onboarding data stays on the phone after submit; photos live in app-private storage only until uploaded.
- The host result is `Pending` after submit. `Completed` and `Rejected` come later from the KYC decision; the host reads them through the status call (the legacy `LoanReject` result is dropped with lending).
- Camera capture for documents, with size and format checks on the phone and again on the BFF (inspection and encryption as for credit slips).
- Location permission: asked once at start; refusal returns the typed `LocationDenied` result, as legacy did.

## Owner answers (23 November 2026)

- Agreement: consent checkbox **and** eSign of the agreement in the first release (eSign simulated in Core until the partner contract exists).
- Re-KYC reuses a signed agreement and its consent from the source review or an earlier approved application. When no signed agreement is on file, the applicant must accept the terms and sign before submitting.
- Agent type: two types, agent and distributor; the type decides which business documents are asked.
- GSTIN: optional for every type; verified through Core when given; never blocks submission.
- The step order above is approved.
