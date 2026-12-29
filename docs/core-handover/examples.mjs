import { createHash } from "node:crypto";

const agentId = "42953e99-d24f-4878-a13e-832729b77916";
const txId = "ecab0cce-94ad-4294-a365-ed650504a574";
const clientRef = "48ee609b-4533-4c0b-b03a-3731d91ae4a9";
const requestId = "java-handover-001";
const otherId = "913468a4-b24c-44e7-9b25-7b7cf592d5fe";
const now = "2026-11-21T09:00:00.000Z";
const later = "2026-11-21T09:00:03.000Z";
const expiry = "2026-11-21T09:05:00.000Z";
const midnight = "2026-11-21T18:30:00.000Z";
const from = "2026-11-21T00:00:00.000Z";
const to = "2026-11-21T23:59:59.000Z";
const mobile = "9876543210";
const aadhaar = "234567890124";
const aadhaarMasked = "XXXXXXXX0124";
const ifsc = "FICT0000001";
const accountNumber = "120000004567";
const bankName = "Fictional Bank";
const verifiedName = "RAVI FICTIONAL";
const capture = {
  pidData: "<PidData><Resp qScore='40'/></PidData>",
  deviceInfo: { dpId: "Demo.RD", rdsId: "Demo.Service", mi: "Demo Scanner", dc: "DEMO-001" },
};
const consent = { aadhaar, consent: true };
const beneficiaryId = "574942cf-ca2c-490d-9fd7-4c5408cc8a39";
const settlementAccountId = "6196163e-ca9c-40f3-80c1-8a162a26dfc1";
const creditId = "4544a12d-9d72-49de-af14-89ad8a4586a0";
const creditRef = "25814119-a3d4-48c4-9151-e3fe0acefb5b";
const bankRef = "SIMREF179525160000042";
const otpRef = "2d36f3a7-0ac7-4c35-ac1e-7688c9fb7671";
const kycRef = "cb985fd0-e603-45be-94e3-c1b15766fada";
const quoteRef = "84ed72b4-6688-4051-a43e-40079582d7b6";
const fetchRef = "f19d310a-84da-40d3-9a37-3d76441ed271";
const senderPath = { mobile };
const agentPath = { agentId };

const request = (fields = {}) => ({
  ...fields,
  headers: { "X-Request-ID": requestId, ...fields.headers },
});
const bodyRequest = (body, path) => request({ body, path });
const readPath = (path) => request({ path });
const readQuery = (query, path) => request({ query, path });
const createRequest = (body) =>
  request({
    body,
    headers: {
      "Idempotency-Key": body.clientRef,
      traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    },
  });

const outcome = (body, scenario, title) => ({ body, scenario, title });
const problem = (status, code, detail, scenario, title = detail) =>
  outcome({ type: "about:blank", title, status, code, detail, requestId }, scenario);
const invalid = (scenario) =>
  problem(
    422,
    "VALIDATION_ERROR",
    "The request does not match the expected schema.",
    scenario,
    "Unprocessable Content",
  );
const error = (status, code, detail, scenario) => problem(status, code, detail, scenario);
const missingSender = error(
  404,
  "SENDER_NOT_FOUND",
  "Sender not found",
  "Use a well-formed mobile that has no registered sender.",
);
const inactiveSender = error(
  409,
  "SENDER_NOT_ACTIVE",
  "Sender is not active",
  "Register a fresh mobile and make this call before verifying the registration OTP.",
);
const wrongOtp = error(
  422,
  "OTP_INVALID",
  "Invalid OTP",
  "Keep the issued reference and use the six-digit OTP `000000`.",
);
const missingWallet = error(
  404,
  "WALLET_NOT_FOUND",
  "Wallet not found",
  "Run with `SIM_AUTO_WALLETS=false` and use a fresh, unseeded agent UUID.",
);
const missingTransaction = error(
  404,
  "TRANSACTION_NOT_FOUND",
  "Transaction not found",
  "Use a fresh, well-formed UUID that has never been used for this lookup.",
);
const missingAccount = error(
  404,
  "ACCOUNT_NOT_FOUND",
  "Settlement account not found",
  "Use a fresh account UUID with no settlement account belonging to this agent.",
);
const badVerification = error(
  422,
  "VERIFICATION_INVALID",
  "Account verification is invalid or has expired",
  "Keep the rest of the request and use a fresh, unissued `verificationRef`.",
);
const badQuote = error(
  422,
  "QUOTE_INVALID",
  "Quote is unknown, expired or does not match",
  "Follow the settlement payout example below, but supply a fresh, unissued `quoteRef`.",
);
const serviceUnavailable = (scenario) => ({
  ...error(503, "SERVICE_UNAVAILABLE", "Service unavailable", scenario),
  headers: { "Retry-After": 5 },
});
export const unavailable = serviceUnavailable(
  "Use the [HTTP stub](README.md#reproducing-unavailable-responses) for this route. " +
    "The simulator has no built-in 503 trigger for this operation.",
);

const entry = (request, responses, note, variants) => ({
  request,
  responses: Object.fromEntries(
    Object.entries(responses).map(([status, values]) => [
      status,
      Array.isArray(values) ? values : [values],
    ]),
  ),
  note,
  variants,
});

const activate =
  "Register the example sender, then verify with the returned `otpRef` and simulator OTP `123456`.";
const activateAndAdd = activate + " Add the example beneficiary and keep its returned ID.";
const startKyc = activate + " Start Aadhaar OTP KYC and use the returned `kycRef`.";
const sender = {
  mobile,
  name: "Asha Rao",
  status: "active",
  kyc: "none",
  aadhaarMasked: null,
  limits: { monthly: 2500000, used: 0, available: 2500000 },
};
const verifiedSender = {
  ...sender,
  kyc: "verified",
  aadhaarMasked,
  limits: { monthly: 20000000, used: 0, available: 20000000 },
};
const beneficiaryInput = { name: "Ravi Kumar", accountNumber, ifsc };
const beneficiary = {
  id: beneficiaryId,
  name: beneficiaryInput.name,
  bankName,
  ifsc,
  accountMasked: "XXXXXXXX4567",
  verified: false,
  verifiedName: null,
};
const settlementVerify =
  "Create a successful settlement verification using the same agent, account number and IFSC. Use `result.verificationRef` within 30 minutes.";
const settlementAdd = settlementVerify + " Add the account and retain its ID.";
const payoutReady =
  settlementAdd +
  ' In local/test, POST the agent ID to `/_sim/settlement/accounts/backdate` using `{ "agentIds": [...] }`, or wait 24 hours.';
const account = {
  id: settlementAccountId,
  bankName,
  ifsc,
  accountMasked: "XXXXXX4567",
  holderName: verifiedName,
  status: "active",
  addedAt: now,
  payoutAllowedAt: "2026-11-22T09:00:00.000Z",
  deletedAt: null,
};
const billInput = { billerId: "cedar-power", params: { accountNumber: "7012345678" } };
const bill = {
  fetchRef,
  customerName: "Asha Rao",
  billNumber: "BILL-5678",
  billDate: "2026-11-21",
  dueDate: "2026-11-28",
  amount: 48600,
  expiresAt: expiry,
};
const pay = {
  clientRef,
  agentId,
  amount: 29900,
  deadline: "2026-11-21T09:01:00.000Z",
  service: "recharge",
  details: { kind: "postpaid", operatorCode: "FICTIONAL", number: mobile },
};
const paid = {
  id: txId,
  clientRef,
  agentId,
  service: pay.service,
  amount: pay.amount,
  state: "success",
  reason: null,
  partnerRef: bankRef,
  result: { operatorRef: bankRef },
  createdAt: now,
  updatedAt: now,
  completedAt: now,
  reversedAt: null,
};
const credit = {
  ...pay,
  clientRef: creditRef,
  amount: 250000,
  service: "credit",
  details: {
    accountRef: "collections-neft",
    depositDate: "2026-11-21",
    mode: "neft",
    utr: "SIMUTR11210001",
  },
};
const approved = {
  ...paid,
  id: creditId,
  clientRef: creditRef,
  service: "credit",
  amount: credit.amount,
  partnerRef: credit.details.utr,
  result: null,
  updatedAt: later,
  completedAt: later,
};
const creditPending = {
  ...approved,
  state: "pending",
  result: null,
  partnerRef: null,
  completedAt: null,
  updatedAt: now,
};
const walletSeed = "Seed this agent with 100000 paise using `POST /_sim/wallets`.";
const agentReportsSeed =
  "Fund the example agent's wallet with 200000 paise and seed activity with " +
  "`POST /_sim/dashboard/seed` using its agent ID. Use the seed's IST date for live calls.";
const reportDate = "2026-11-21";
const reportWindow = { from: reportDate, to: reportDate };
const reversedRefund = {
  id: txId,
  service: "recharge",
  status: "reversed",
  amount: 24914,
  requestedAt: now,
};
const bbpsCommission = {
  service: "bbps",
  label: "Bill payments",
  slabs: [
    {
      minAmount: 1,
      maxAmount: 50000,
      kind: "commission",
      rate: { type: "flat", amount: 100 },
      gstNote: null,
      tdsNote: "Gross amount before any applicable TDS.",
    },
    {
      minAmount: 50001,
      maxAmount: null,
      kind: "commission",
      rate: { type: "percent", basisPoints: 25, maxAmount: 1000 },
      gstNote: null,
      tdsNote: "Gross amount before any applicable TDS.",
    },
  ],
};
const paySuccess =
  walletSeed + " Use a future deadline, a fresh key and the default success scenario.";
const names = (entries) => entries.map(([code, name]) => ({ code, name }));
const rechargeOperators = names([
  ["FICTIONAL", "Fictional Mobile"],
  ["SAMPLE", "Sample Telecom"],
  ["EXAMPLE", "Example Wireless"],
]);
const rechargeCircles = names([
  ["DL", "Delhi"],
  ["MH", "Maharashtra"],
  ["KA", "Karnataka"],
  ["WB", "West Bengal"],
]);
const rechargePlans = [
  ["unlimited", 199, "28 days", "Unlimited calls and 2 GB of data"],
  ["unlimited", 299, "28 days", "Unlimited calls and 1.5 GB of data per day"],
  ["unlimited", 549, "56 days", "Unlimited calls and 1.5 GB of data per day"],
  ["data", 19, "1 day", "1 GB of data"],
  ["data", 49, "7 days", "3 GB of data"],
  ["data", 99, "28 days", "6 GB of data"],
  ["talktime", 20, "No expiry", "Talktime credit"],
  ["talktime", 100, "No expiry", "Talktime credit"],
  ["topup", 149, "14 days", "Calls and 1 GB of data"],
  ["topup", 249, "28 days", "Calls and 3 GB of data"],
].map(([category, rupees, validity, description], index) => ({
  id: `FICTIONAL_KA_${index + 1}`,
  category,
  amount: rupees * 100,
  validity,
  description,
}));
const banks = ["Acorn", "Bluebell", "Cedar", "Dawn", "Elm", "Fern", "Grove", "Horizon"].map(
  (name, i) => ({ iin: String(900001 + i), name: `${name} Bank` }),
);
const variant = (title, request, status, body, scenario) => ({
  title,
  request,
  status,
  body,
  scenario,
});

const bookingId = "c4a1f3de-7a1b-4f0e-9e2a-5b0f2f6a8c11";
const rdScan = {
  id: "rd-scan",
  name: "RD Fingerprint Scanner",
  kind: "rd",
  price: 150000,
  deposit: 0,
  subscription: { name: "RD service", durationMonths: 12, price: 15000 },
  gst: 29700,
  total: 194700,
  available: true,
};
const deliveryAddress = {
  recipient: "Ravi Fictional",
  line1: "12 Sample Street",
  city: "Pune",
  state: "Maharashtra",
  postalCode: "411001",
};
const bookingRequest = {
  agentId,
  clientRef: bookingId,
  modelId: "rd-scan",
  quantity: 1,
  address: deliveryAddress,
  total: 194700,
  deadline: expiry,
};
const bookingSummary = {
  id: bookingId,
  model: rdScan,
  quantity: 1,
  total: 194700,
  status: "booked",
  createdAt: now,
  courier: null,
  trackingNumber: null,
  dispatchedAt: null,
  deliveredAt: null,
  payment: { id: bookingId, state: "success", reason: null },
};
const booking = {
  ...bookingSummary,
  address: deliveryAddress,
  events: [{ status: "booked", at: now }],
};
const dispatchedAt = "2026-11-21T09:05:00.000Z";
const deliveredAt = "2026-11-21T09:10:00.000Z";
const deliveredBooking = {
  ...booking,
  status: "delivered",
  courier: "Simulator Courier",
  trackingNumber: `SIM-${bookingId}`,
  dispatchedAt,
  deliveredAt,
  events: [
    { status: "booked", at: now },
    { status: "dispatched", at: dispatchedAt },
    { status: "delivered", at: deliveredAt },
  ],
};
const deviceSeed =
  walletSeed.replace("100000", "400000") +
  " Book the example device with a fresh key and the default success scenario.";
const missingBooking = error(
  404,
  "DEVICE_BOOKING_NOT_FOUND",
  "Booking not found",
  "Use a well-formed booking ID that does not belong to this agent.",
);

const kycSessionRef = "7c0f6d52-5f4e-4a8b-9d52-0e0ccf7d2d10";
const kycPartnerId = "0b8d3b1a-6a7f-4f58-8d7c-5c1d4f0f9a21";
const kycOtpSession = {
  sessionRef: kycSessionRef,
  step: "otp",
  mode: "initial",
  aadhaarMasked: aadhaarMasked,
  expiresAt: "2026-11-21T09:10:00.000Z",
  resendAvailableAt: "2026-11-21T09:00:30.000Z",
  sendsLeft: 2,
};
const kycBiometricSession = {
  ...kycOtpSession,
  step: "biometric",
  resendAvailableAt: null,
};
const kycVerified = {
  status: "verified",
  verifiedAt: now,
  rekycDueAt: "2027-11-21T09:00:00.000Z",
  reason: null,
  partners: [
    {
      code: "fictional-bank",
      name: "Fictional Bank",
      status: "verified",
      rekycDueAt: "2027-11-21T09:00:00.000Z",
      reason: null,
    },
  ],
  session: null,
};
const kycNotStarted = {
  status: "not_started",
  verifiedAt: null,
  rekycDueAt: null,
  reason: null,
  partners: [],
  session: null,
};
const kycDocId = "d3f1a9c27b0e4d5a8c61b2f4";
const kycNightDocId = "d9a47e1c05b83f26d4e7a1c0";
const kycRecord = {
  captured: [
    {
      key: "personal",
      title: "Personal details",
      fields: [
        { key: "name", label: "Full name", value: "Ravi Fictional", masked: false },
        { key: "dob", label: "Date of birth", value: "1988-04-12", masked: false },
        { key: "mobile", label: "Mobile", value: "XXXXXX3210", masked: true },
      ],
    },
    {
      key: "aadhaar",
      title: "Aadhaar",
      fields: [{ key: "number", label: "Aadhaar number", value: aadhaarMasked, masked: true }],
    },
  ],
  documents: [
    {
      documentId: kycDocId,
      type: "pan_card",
      label: "PAN card",
      contentType: "application/pdf",
      sizeBytes: 612,
      uploadedAt: now,
      status: "accepted",
      reason: null,
    },
    {
      documentId: kycNightDocId,
      type: "shop_photo_night",
      label: "Shop photo (night)",
      contentType: "image/png",
      sizeBytes: 2048,
      uploadedAt: now,
      status: "pending",
      reason: null,
    },
  ],
};
const kycFile = {
  documentId: kycDocId,
  contentType: "application/pdf",
  filename: "pan-card.pdf",
  sizeBytes: 12,
  contentBase64: "JVBERi0xLjQKJSVFT0YK",
};
const reviewId = "kr_example01";
const reviewPath = { reviewId };
const reviewDocumentPath = { reviewId, documentId: kycDocId };
const reviewCatalogue = {
  items: [
    ["DOCUMENT_EXPIRED", "Document has expired", "दस्तावेज़ की अवधि समाप्त हो गई है"],
    ["DOCUMENT_UNREADABLE", "Document is unreadable", "दस्तावेज़ पढ़ा नहीं जा सकता"],
    [
      "INFORMATION_MISMATCH",
      "Submitted information does not match",
      "दिया गया विवरण मेल नहीं खाता",
    ],
    [
      "KYC_DOCUMENT_MISMATCH",
      "Document details do not match the agent record",
      "दस्तावेज़ का विवरण एजेंट रिकॉर्ड से मेल नहीं खाता",
    ],
    ["OTHER", "Other (see remark)", "अन्य (टिप्पणी देखें)"],
  ].map(([code, labelEn, labelHi]) => ({
    code,
    label: labelEn,
    labelEn,
    labelHi,
    status: "active",
    scope: "both",
    version: 1,
  })),
};
const reviewFile = { ...kycFile, sizeBytes: Buffer.from(kycFile.contentBase64, "base64").length };
const reviewDocuments = kycRecord.documents.map(({ reason: _reason, ...document }) => ({
  ...document,
  sizeBytes: document.documentId === kycDocId ? reviewFile.sizeBytes : document.sizeBytes,
  status: "pending",
  reasonCode: null,
}));
const reviewSummary = {
  reviewId,
  agentId,
  agentMobile: "9999000001",
  agentPanMasked: "XXXXXX231F",
  agentName: "Ravi Fictional",
  submittedAt: now,
  status: "pending",
  decidedAt: null,
  version: 1,
  documentCount: reviewDocuments.length,
};
const reviewDetail = {
  ...reviewSummary,
  captured: kycRecord.captured,
  documents: reviewDocuments,
  decisionHistory: [],
};
const reviewClassification = {
  clientRef,
  actorRef: "staff_example",
  expectedVersion: 1,
  type: "tax_id",
};
const reviewApproval = {
  clientRef: otherId,
  actorRef: "staff_example",
  expectedVersion: 2,
  outcome: "approved",
  remark: "Checked the submitted documents.",
  documents: reviewDocuments.map(({ documentId }) => ({ documentId, outcome: "approved" })),
};
const reviewRejection = {
  ...reviewApproval,
  clientRef: creditRef,
  outcome: "rejected",
  remark: "The PAN scan is unreadable.",
  documents: [
    { documentId: kycDocId, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" },
    ...reviewApproval.documents.slice(1),
  ],
};
const reviewCorrection = {
  clientRef: creditRef,
  actorRef: "staff_example",
  expectedVersion: 3,
  reasonCode: "INFORMATION_MISMATCH",
  reason: "Verified the updated shop address against the replacement evidence.",
  fields: { shopAddress: "18 Sample Lane" },
  replacements: [reviewFile],
};
const reviewWrite = (body, path) =>
  request({ body, path, headers: { "Idempotency-Key": body.clientRef } });
const missingReview = error(
  404,
  "KYC_REVIEW_NOT_FOUND",
  "Review not found",
  "Send a well-formed review ID that does not exist.",
);
const missingReviewDocument = error(
  404,
  "KYC_DOCUMENT_NOT_FOUND",
  "Document not found",
  "Send a document ID outside the selected review.",
);
const staleReview = error(
  409,
  "KYC_REVIEW_VERSION_MISMATCH",
  "Review version has changed",
  "Make a new write with an outdated version of a pending review.",
);
const closedReview = error(
  409,
  "KYC_REVIEW_CLOSED",
  "Review is already decided",
  "After finalising the review, submit a valid write with a fresh key.",
);
const replayedReview = error(
  409,
  "IDEMPOTENCY_CONFLICT",
  "Idempotency key was reused",
  "Retry a successful write using the same key and a different body.",
);
const seedReviews =
  "Provision the test fixture agents or seed them with `POST /_sim/kyc/reviews/seed`.";
const kycDocumentPath = { agentId, documentId: kycDocId };
const kycPartnerRecordPath = { agentId, partnerAgentId: kycPartnerId };
const kycPartnerDocumentPath = { ...kycPartnerRecordPath, documentId: kycDocId };
const missingKycRecord = error(
  404,
  "KYC_RECORD_NOT_FOUND",
  "KYC record not found",
  "Call an external Core sandbox with an unknown agent UUID (the local simulator synthesizes records for any UUID).",
);
const missingKycDocument = error(
  404,
  "KYC_DOCUMENT_NOT_FOUND",
  "Document not found",
  "Use a well-formed document ID that is not in the record for this agent.",
);
const notManagedPartner = error(
  403,
  "KYC_PARTNER_NOT_ALLOWED",
  "This agent is not managed by you",
  "Use a partner ID that is not one of this agent's managed agents (the simulator seeds them with `POST /_sim/kyc/partners`).",
);
const kycStart = bodyRequest({ aadhaar, consent: true }, agentPath);
const kycOtpBody = { sessionRef: kycSessionRef, otp: "123456" };
const kycBiometricBody = { sessionRef: kycSessionRef, ...capture };
const kycReset =
  'Reset the agent with `POST /_sim/kyc/state` and `{ "agentIds": [...], "state": "reset" }`. ';
const kycStarted = kycReset + "Start eKYC with the example Aadhaar. ";
const kycVerifiedSeed = kycStarted + "Verify the OTP `123456`. ";
const missingKycSession = error(
  404,
  "KYC_SESSION_NOT_FOUND",
  "eKYC session not found",
  "Use a well-formed `sessionRef` that was not issued to this agent.",
);
const kycOtpLimit = error(
  429,
  "KYC_OTP_LIMIT",
  "OTP limit reached. Start again later",
  "Send the OTP three times (start plus two resends, each after the cooldown), then resend again. Or send three wrong OTPs and then verify again.",
);
const kycCooldown = {
  ...error(
    429,
    "KYC_OTP_COOLDOWN",
    "Wait before requesting another OTP",
    "Resend within 30 seconds of the last send.",
  ),
  headers: { "Retry-After": 25 },
};
const kycBankDown = (scenario) => ({
  ...error(503, "SERVICE_UNAVAILABLE", "Service unavailable", scenario),
  headers: { "Retry-After": 5 },
});
const kycOtpState = error(
  409,
  "KYC_SESSION_STATE",
  "The OTP is already verified",
  "Verify the OTP, then send the OTP or verify it again.",
);

export const pageNotes = {
  onboarding:
    "Core owns application versions, evidence and partner outcomes. The BFF owns applicant identity and stage progression. See the [onboarding simulator scenarios](../CORE_CONTRACT.md#onboarding-simulator-scenarios).",
  "kyc-reviews":
    "Admin-api calls these operations over Core service transport. Core owns the review record, documents and final outcome.",
  recharge:
    "Use the [transaction create operation](transactions.md#post-v1transactions) to submit a recharge.",
  bbps: "Fetch the bill when required, then quote the bill amount. Pass the same biller parameters and references with the quoted total to [transaction create](transactions.md#post-v1transactions). See the [draft.30 BBPS handover note](bbps-draft-30.md).",
  bc: 'DMT catalogue and registration routes use `/v1/dmt`. Transfers and penny-drop verification use [transaction create](transactions.md#post-v1transactions) with `service: "bc"`.',
  settlement:
    'Use [transaction create](transactions.md#post-v1transactions) with `service: "settlement"` for penny-drop verification and bank payouts. Pay a payout quote\'s total including the fee and GST.',
  aeps: 'Agent authentication expires at midnight IST. Use [transaction create](transactions.md#post-v1transactions) with `service: "aeps"` after authenticating. The PID examples contain synthetic simulator markers.',
  devices:
    "Bookings are money writes: Core debits the wallet when it accepts a booking and sets the transaction `service` to `devices`. Delivery tracking reads are on this page. The simulator drives dispatch with `POST /_sim/devices/dispatch`.",
  agents: "Agent-scoped reads use the BFF agent UUID. Core owns the wallet and ledger.",
  transactions:
    "This path group also covers wallet-credit requests and their back-office decisions. Use fresh keys for separate scenarios. Fixed sample timestamps and generated IDs stand in for live simulator values.",
};

const subAgentId = "3a6f0c52-9b1d-4e87-8f2a-6d41b7c0e5a3";
const subAgentRef = "0d9e4b7a-52c1-4f36-a8e0-91b3c7d2f654";
const subAgentPath = { agentId, subAgentId };
const subAgentSeed =
  'Seed the manager with `POST /_sim/subagents/seed` and `{ "agentId" }` (four sub-agents: active, active, inactive, pending). ';
const subAgentInput = {
  mobile: "9811100001",
  firstName: "Meera",
  lastName: "Sample",
  address: "12 Sample Street, Pune",
  state: "MH",
  pinCode: "411001",
};
const subAgentCreate = { ...subAgentInput, clientRef: subAgentRef };
const subAgentServices = [
  { code: "recharge", name: "Recharge", enabled: true },
  { code: "bbps", name: "Bill payments", enabled: true },
  { code: "bc", name: "Money transfer", enabled: false },
  { code: "aeps", name: "AePS", enabled: false },
];
const subAgent = {
  id: subAgentId,
  name: "Asha Fictional",
  mobileMasked: "XXXXXX0001",
  status: "active",
  createdAt: now,
  enabledServices: ["recharge", "bbps"],
  firstName: "Asha",
  lastName: "Fictional",
  address: "12 Sample Street",
  state: { code: "MH", name: "Maharashtra" },
  pinCode: "411001",
  limit: 2500000,
  managerLimit: 10000000,
  services: subAgentServices,
};
const newSubAgent = {
  ...subAgent,
  name: "Meera Sample",
  mobileMasked: "XXXXXX0001",
  status: "pending",
  enabledServices: [],
  firstName: "Meera",
  lastName: "Sample",
  address: "12 Sample Street, Pune",
  limit: 0,
  services: subAgentServices.map((item) => ({ ...item, enabled: false })),
};
const notManager = error(
  403,
  "SUBAGENT_NOT_MANAGER",
  "This agent does not manage sub-agents",
  "Call with an agent that was never seeded with `POST /_sim/subagents/seed`.",
);
const missingSubAgent = error(
  404,
  "SUBAGENT_NOT_FOUND",
  "Sub-agent not found",
  subAgentSeed +
    "Use a well-formed ID that is not one of this manager's sub-agents. Another manager's sub-agent answers the same way.",
);

const upiId = "7b2d9c14-3e5f-4a60-b8d1-0c4f6e2a9d57";
const upiRef = "e6a1f0c3-8d24-4b79-9a5e-3f7c1d0b2e48";
const upiMobile = "9876543210";
const upiPath = { agentId, id: upiId };
const upiLimits = {
  minAmount: 10000,
  maxAmount: 500000,
  step: 10000,
  dailyMax: 5000000,
  dailyUsed: 0,
  quickAmounts: [10000, 50000, 100000, 200000, 500000],
  qrValiditySeconds: 120,
};
const upiQuote = {
  amount: 100000,
  fee: 500,
  payable: 100500,
  commission: 300,
  walletCredit: 100800,
  qrValiditySeconds: 120,
};
const upiCreate = {
  clientRef: upiRef,
  amount: 100000,
  payable: 100500,
  customerMobile: upiMobile,
  consent: true,
};
const upiCollection = {
  id: upiId,
  clientRef: upiRef,
  customerMobile: upiMobile,
  amount: 100000,
  fee: 500,
  payable: 100500,
  commission: 300,
  status: "pending",
  reason: null,
  qrPayload:
    "upi://pay?pa=7b2d9c14@simbank&pn=Fictional%20Cash&tr=7b2d9c14-3e5f-4a60-b8d1-0c4f6e2a9d57&am=1005.00&cu=INR&tn=Cash%20withdrawal",
  expiresAt: "2026-11-21T09:02:00.000Z",
  utr: null,
  walletCredit: null,
  createdAt: now,
  updatedAt: now,
  paidAt: null,
  completedAt: null,
};
const upiPaid = {
  ...upiCollection,
  status: "success",
  utr: "UPI000000000042",
  walletCredit: 100800,
  paidAt: later,
  updatedAt: later,
  completedAt: later,
};
const upiMissing = error(
  404,
  "UPI_COLLECTION_NOT_FOUND",
  "Collection not found",
  "Use a well-formed UUID that is not one of this agent's collections.",
);
const upiDisabled = error(
  403,
  "UPI_SERVICE_DISABLED",
  "UPI cash withdrawal is not enabled for this agent",
  'Call `POST /_sim/upi/scenario` with `{ "agentId", "scenario": "disabled" }` first.',
);
const upiBadMobile = error(
  422,
  "UPI_MOBILE_INVALID",
  "Customer mobile number is not valid",
  "Send a mobile made of one repeated number, such as `7777777777`.",
);
const upiBadAmount = error(
  422,
  "AMOUNT_OUT_OF_RANGE",
  "Amount is outside the allowed limits",
  "Send an amount below 10000 paise, above 500000 paise or not a multiple of 10000.",
);

const pgCard = { network: "Visa", type: "debit" };
const pgQuoteInput = {
  amount: 100000,
  category: "UTILITY",
  method: "card",
  bin: "400000",
  last4: "1111",
};
const pgQuote = {
  amount: 100000,
  method: "card",
  fee: 500,
  settlementAmount: 99500,
  card: pgCard,
  category: "UTILITY",
  last4: "1111",
};
const pgCreate = {
  ...pgQuoteInput,
  expectedFee: 500,
  mode: "settle_later",
  accountId: null,
  customerMobile: mobile,
  clientRef,
  returnUrl: "https://portal.v2.localhost:8443/pg/return",
};
const pgPayment = {
  ...pgQuote,
  id: txId,
  mode: "settle_later",
  customerMobile: mobile,
  accountId: null,
  accountLast4: null,
  status: "pending",
  reason: null,
  providerRef: null,
  createdAt: now,
  expiresAt: expiry,
  completedAt: null,
};
const pgSession = { ...pgPayment, redirectUrl: `http://127.0.0.1:3201/_sim/pg/hosted/${otherId}` };
const pgPaid = { ...pgPayment, status: "success", providerRef: `PG-${txId}`, completedAt: later };
const pgPendingAccount = {
  id: settlementAccountId,
  holderName: verifiedName,
  last4: "4567",
  ifsc,
  status: "pending",
  otpExpiresAt: expiry,
};
const pgActive = { ...pgPendingAccount, status: "active", otpExpiresAt: null };
const pgMissingAccount = error(
  404,
  "PG_ACCOUNT_NOT_FOUND",
  "Beneficiary not found",
  "Use an unknown or other agent's account ID.",
);
const badPgAgentId = error(422, "VALIDATION_ERROR", "Invalid agent ID", "Use a non-UUID agent ID.");

const licLookup = {
  policyNumber: "123456780",
  email: "customer@example.test",
  dateOfBirth: "1980-01-01",
};
const licPolicy = {
  policyNumber: licLookup.policyNumber,
  fetchRef,
  holderName: "Simulated LIC customer",
  dueDate: "2026-11-28",
  amount: 125000,
  expiresAt: "2026-11-21T09:05:00.000Z",
};
const licQuote = {
  fetchRef,
  amount: 125000,
  fee: 500,
  total: 125500,
  expiresAt: licPolicy.expiresAt,
};
const licPaid = {
  id: txId,
  policyNumber: licLookup.policyNumber,
  amount: 125000,
  fee: 500,
  total: 125500,
  status: "success",
  reason: null,
  providerRef: `LIC-${txId}`,
  createdAt: now,
  completedAt: later,
};
const licAlreadyPaid = error(
  409,
  "LIC_ALREADY_PAID",
  "This LIC premium has already been paid",
  "Use a policy ending 04, or one paid successfully earlier.",
);
const licPending = error(
  409,
  "LIC_PAYMENT_IN_PROGRESS",
  "A payment is pending for this LIC premium",
  "Start a 02 payment, then request another payment for the same policy while it is pending.",
);
const licQuoteInvalid = error(
  422,
  "QUOTE_INVALID",
  "Fetch the premium again",
  "Use an expired or unissued fetch reference, or change the expected total on submit.",
);
const licPayRequest = request({
  path: agentPath,
  body: { fetchRef, clientRef, expectedTotal: licQuote.total },
  headers: { "Idempotency-Key": clientRef },
});

const cmsFields = [
  {
    id: "loan_ref",
    label: "Loan reference",
    format: "alphanumeric",
    required: true,
    minLength: 6,
    maxLength: 20,
  },
  {
    id: "mobile",
    label: "Registered mobile",
    format: "mobile",
    required: true,
    minLength: 10,
    maxLength: 10,
  },
];
const cmsLookup = { billerId: "loan", fields: { loan_ref: "LOAN1000", mobile: "9000000000" } };
const cmsReference = {
  fetchRef,
  billerId: "loan",
  billerName: "Example Finance",
  reference: cmsLookup.fields.loan_ref,
  customerName: "Simulated CMS customer",
  dueDate: "2026-11-28",
  amountRule: { kind: "fixed", amount: 125000 },
  expiresAt: licPolicy.expiresAt,
};
const cmsQuoteInput = { fetchRef, amount: 125000 };
const cmsQuote = { ...cmsQuoteInput, fee: 500, total: 125500, expiresAt: cmsReference.expiresAt };
const cmsPaid = {
  id: txId,
  billerId: cmsReference.billerId,
  billerName: cmsReference.billerName,
  reference: cmsReference.reference,
  amount: cmsQuote.amount,
  fee: cmsQuote.fee,
  total: cmsQuote.total,
  status: "success",
  reason: null,
  providerRef: `CMS-${txId}`,
  createdAt: now,
  completedAt: later,
};
const cmsQuoteInvalid = error(
  422,
  "QUOTE_INVALID",
  "Fetch the reference again",
  "Use an expired or unissued fetch reference.",
);
const cmsAmountMismatch = error(
  422,
  "CMS_AMOUNT_MISMATCH",
  "Amount does not match the biller's rules",
  "Use a reference ending 04, submit the wrong principal, or change the quoted total.",
);
const cmsAlreadyPaid = error(
  409,
  "CMS_ALREADY_PAID",
  "This collection has already been paid",
  "Pay a fixed due and request a second collection for the same due.",
);
const cmsPending = error(
  409,
  "CMS_PAYMENT_IN_PROGRESS",
  "A payment is pending",
  "Start a 02 payment and request another payment for that reference before it resolves.",
);

const netMember = {
  id: otherId,
  name: "Asha Fictional",
  mobile: "9000000010",
  status: "active",
  consented: true,
};
const netQuoteInput = { kind: "credit", recipientId: otherId, amount: 25000 };
const netQuote = {
  ...netQuoteInput,
  id: quoteRef,
  recipient: { id: otherId, name: netMember.name, mobile: netMember.mobile },
  fee: 0,
  total: 25000,
  minAmount: 100,
  maxAmount: 500000,
  expiresAt: expiry,
};
const netTransfer = {
  id: txId,
  kind: "credit",
  direction: "sent",
  counterparty: { id: otherId, name: netMember.name, mobile: netMember.mobile },
  amount: 25000,
  fee: 0,
  total: 25000,
  remarks: "Float top-up",
  status: "success",
  reason: null,
  createdAt: now,
  completedAt: now,
};
const netConsent = {
  reversal: {
    accepted: false,
    termsVersion: "reversal-1",
    updatedAt: null,
    terms:
      "Allow your current distributor to pull funds from your wallet. You can withdraw consent for future reversals at any time.",
  },
  accepted: true,
  managerId: agentId,
  termsVersion: "1",
  terms:
    "Allow your current distributor to send credit to your wallet. You can withdraw consent for future credits at any time.",
  updatedAt: now,
};
const notSender = error(
  403,
  "NETWORK_NOT_SENDER",
  "Account cannot send transfers",
  "Call a sending operation for an agent that has no FOS sub-agent manager record.",
);
const netNotFound = error(
  404,
  "NETWORK_RECIPIENT_NOT_FOUND",
  "Recipient not found",
  "Use an unknown agent, the sender, or an agent in the wrong network for the transfer kind.",
);
const netInactive = error(
  409,
  "NETWORK_RECIPIENT_INACTIVE",
  "Recipient is inactive",
  "Quote a transfer to an agent whose status is inactive or pending.",
);
const netNotConsented = error(
  409,
  "NETWORK_NOT_CONSENTED",
  "Recipient has not consented",
  "Quote a credit to a member that has not accepted the current terms.",
);
const netLimit = error(
  422,
  "NETWORK_LIMIT_EXCEEDED",
  "Amount is outside the transfer limit",
  "Quote below the minimum or above the sender's limit (the simulator caps it at ₹5,000).",
);
const netQuoteInvalid = error(
  422,
  "QUOTE_INVALID",
  "Review a fresh quote",
  "Use an expired, unissued, other agent's or already used quote, or change the expected total.",
);

const applicationId = "85fbbd9c-def2-4d85-a670-af719be6bce1";
const applicationPath = { applicationId };
const attemptId = "4fc49f49-f489-4af7-aa20-3f854d63d24c";
const attemptPath = { ...applicationPath, attemptId };
const applicant = { mobile: "9999000001", pan: "ABCDE0123A", agentType: "agent", locale: "en" };
const onboardingName = "Ravi Fictional";
const onboardingPersonal = { name: onboardingName, email: "ravi@example.test", dob: "1990-01-01" };
const onboardingAddress = {
  line1: "1 Fictional Lane",
  pincode: "560001",
  state: "Karnataka",
  district: "Fictional East",
  tehsil: "Cedar",
};
const onboardingIdentity = {
  aadhaarMasked,
  name: onboardingName,
  dob: onboardingPersonal.dob,
  address: onboardingAddress,
  photoPresent: true,
};
const onboardingOcrFields = { accountNumber: "120000004561", ifsc, holderName: onboardingName };
const onboardingDraft = {
  applicationId,
  agentId,
  mobile: applicant.mobile,
  panMasked: "XXXXXX123A",
  agentType: "agent",
  locale: "en",
  version: 1,
  status: "draft",
  sourceReviewId: null,
  reviewId: null,
  reviewStatus: null,
  corrections: [],
  correctedSections: [],
  sections: {},
  documents: [],
  panCheck: null,
  aadhaarOtp: null,
  aadhaar: null,
  wallet: null,
  gstinCheck: null,
  bankCheck: null,
  bankOcr: null,
  agreementConsent: null,
  agreement: null,
  esign: null,
};
const onboardingFile = {
  ...reviewFile,
  filename: "agreement.pdf",
  sha256: createHash("sha256")
    .update(Buffer.from(reviewFile.contentBase64, "base64"))
    .digest("hex"),
};
const onboardingDoc = {
  type: "bank_proof",
  documentId: onboardingFile.documentId,
  label: "Cheque or passbook",
  uploadedAt: now,
  contentType: onboardingFile.contentType,
  sizeBytes: onboardingFile.sizeBytes,
  sha256: onboardingFile.sha256,
  reviewStatus: "uploaded",
  reasonCode: null,
};
const onboardTerms = { termsVersion: "2026-11", acceptedAt: now };
const onboardAgreement = {
  documentId: onboardingFile.documentId,
  sizeBytes: onboardingFile.sizeBytes,
  sha256: onboardingFile.sha256,
};
const onboardSignBase = { agreementConsent: onboardTerms, agreement: onboardAgreement };
const onboardPan = {
  status: "active",
  name: onboardingName,
  submittedName: onboardingName,
  nameMatch: "match",
  declaration: null,
};
const onboardOtp = {
  sessionRef: otpRef,
  aadhaarMasked,
  expiresAt: expiry,
  resendAvailableAt: later,
  sendsLeft: 2,
};
const onboardBank = {
  attemptId,
  status: "success",
  accountMasked: "XXXXXXXX4561",
  ifsc,
  holderName: onboardingName,
  returnedName: onboardingName,
  nameMatch: "match",
  score: 100,
  mismatchAcceptedAt: null,
  failureCode: null,
};
const onboardBankFailed = {
  ...onboardBank,
  status: "failed",
  returnedName: null,
  nameMatch: null,
  score: null,
  failureCode: "BANK_DECLINED",
};
const onboardWallet = {
  attemptId,
  status: "pending",
  redirectUrl: `https://onboarding.example/_sim/onboarding/hosted/wallet/${attemptId}`,
  failureCode: null,
  identity: null,
};
const onboardEsign = {
  attemptId,
  status: "pending",
  redirectUrl: `https://onboarding.example/_sim/onboarding/hosted/esign/${attemptId}`,
  failureCode: null,
  signedDocument: null,
};
const signedAgreement = { ...onboardingDoc, type: "signed_agreement", label: "Signed agreement" };
const onboardSigned = { ...onboardEsign, status: "success", signedDocument: signedAgreement };
const onboardingCorrection = {
  kind: "document",
  key: "bank_proof",
  reasonCode: "DOCUMENT_UNREADABLE",
};
const missingApplication = error(
  404,
  "ONBOARDING_NOT_FOUND",
  "Application not found",
  "Use an unused application UUID.",
);
const missingAttempt = error(
  404,
  "ONBOARDING_NOT_FOUND",
  "Partner attempt not found",
  "Use an unused attempt UUID on a valid application.",
);
const onboardingConflict = error(
  409,
  "ONBOARDING_VERSION_MISMATCH",
  "Application version has changed",
  "Save a step, then send a new key with the old version.",
);
const onboardingStateConflict = error(
  409,
  "ONBOARDING_STATE_CONFLICT",
  "An application already exists for this applicant or review",
  "Repeat creation with a fresh key and the same applicant or review.",
);
const onboardingInvalid = invalid("Send an invalid or missing required field in the request.");
const onboardingWrite = (body, changes, scenario, { version = 1, responses = {} } = {}) =>
  entry(
    request({
      path: applicationPath,
      body: { clientRef, expectedVersion: version, ...body },
      headers: { "Idempotency-Key": clientRef },
    }),
    {
      200: outcome({ ...onboardingDraft, ...changes, version: version + 1 }, scenario),
      404: missingApplication,
      409: onboardingConflict,
      422: onboardingInvalid,
      503: unavailable,
      ...responses,
    },
  );
const onboardingRead = (path, body, scenario, responses = {}) =>
  entry(readPath(path), {
    200: outcome(body, scenario),
    404: missingApplication,
    422: onboardingInvalid,
    ...responses,
  });
const onboardResendLimited = {
  ...error(
    429,
    "KYC_OTP_COOLDOWN",
    "Wait before requesting another OTP",
    "Resend before the 30-second cooldown ends.",
  ),
  headers: { "Retry-After": 30 },
};
const onboardingExamples = {
  createOnboardingApplication: entry(createRequest({ ...applicant, clientRef }), {
    200: outcome(
      onboardingDraft,
      "Replay the same body and `Idempotency-Key`; Core returns the saved draft.",
    ),
    201: outcome(onboardingDraft, "Create using a fictional mobile with no draft."),
    409: onboardingStateConflict,
    422: onboardingInvalid,
    503: unavailable,
  }),
  createRekycApplication: entry(
    createRequest({ clientRef, sourceReviewId: reviewId, corrections: [onboardingCorrection] }),
    {
      200: outcome(
        { ...onboardingDraft, sourceReviewId: reviewId, corrections: [onboardingCorrection] },
        "Replay the same body and `Idempotency-Key`; Core returns the saved correction draft.",
      ),
      201: outcome(
        { ...onboardingDraft, sourceReviewId: reviewId, corrections: [onboardingCorrection] },
        "Use the latest final rejected review for this agent.",
      ),
      404: error(
        404,
        "KYC_REVIEW_NOT_FOUND",
        "Source KYC review not found",
        "Use an unused review ID.",
      ),
      409: onboardingStateConflict,
      422: onboardingInvalid,
      503: unavailable,
    },
  ),
  getOnboardingApplication: onboardingRead(
    applicationPath,
    onboardingDraft,
    "Read the ID returned by creation.",
  ),
  updateOnboardingSection: onboardingWrite(
    { section: "personal", data: onboardingPersonal },
    { sections: { personal: onboardingPersonal } },
    "Save the personal section in full.",
  ),
  registerOnboardingDocument: onboardingWrite(
    {
      type: onboardingDoc.type,
      contentType: onboardingFile.contentType,
      sizeBytes: onboardingFile.sizeBytes,
      sha256: onboardingFile.sha256,
      contentBase64: onboardingFile.contentBase64,
    },
    { documents: [onboardingDoc] },
    "Upload the bytes of a fictional cheque PDF.",
    {
      responses: {
        413: error(
          413,
          "PAYLOAD_TOO_LARGE",
          "Payload Too Large",
          "Exceed the route's encoded JSON body limit.",
        ),
      },
    },
  ),
  checkOnboardingPan: onboardingWrite(
    { name: onboardingName },
    { panCheck: onboardPan },
    "Use a PAN ending in A and Ravi Fictional.",
  ),
  declareOnboardingPanName: onboardingWrite(
    { name: onboardingName, consent: true },
    {
      panMasked: "XXXXXX123M",
      panCheck: {
        ...onboardPan,
        name: "Asha Fictional",
        nameMatch: "mismatch",
        declaration: { name: onboardingName, acceptedAt: now },
      },
    },
    "Use a PAN ending in M. Pick one of the comparison names after checking PAN.",
    { version: 2 },
  ),
  startOnboardingAadhaarOtp: onboardingWrite(
    { aadhaar, consent: true },
    { aadhaarOtp: onboardOtp },
    "Send the fictional Aadhaar fixture with consent.",
  ),
  resendOnboardingAadhaarOtp: onboardingWrite(
    { sessionRef: otpRef },
    {
      aadhaarOtp: { ...onboardOtp, sendsLeft: 1 },
    },
    "Wait for the resend cooldown and use the session reference.",
    { version: 2, responses: { 429: onboardResendLimited } },
  ),
  verifyOnboardingAadhaarOtp: onboardingWrite(
    { sessionRef: otpRef, otp: "123456" },
    {
      aadhaar: onboardingIdentity,
    },
    "Verify an active session with the simulator OTP.",
    {
      version: 2,
      responses: {
        429: error(
          429,
          "KYC_OTP_LIMIT",
          "Request another OTP",
          "Use three different keys for wrong OTP guesses, then try again.",
        ),
      },
    },
  ),
  startOnboardingWallet: onboardingWrite(
    { consent: true, returnUrl: "https://portal.example.test/onboarding/return/wallet" },
    { wallet: onboardWallet },
    "Start an identity-wallet attempt with consent and returnUrl.",
  ),
  getOnboardingWallet: onboardingRead(
    attemptPath,
    {
      ...onboardWallet,
      status: "success",
      identity: onboardingIdentity,
    },
    "Poll after one second using the issued attempt ID.",
    {
      200: [
        outcome(onboardWallet, "Poll before the simulated partner finishes.", "Pending"),
        outcome(
          { ...onboardWallet, status: "success", identity: onboardingIdentity },
          "Poll a successful attempt after one second.",
          "Success",
        ),
        outcome(
          { ...onboardWallet, status: "failed", failureCode: "WALLET_DECLINED" },
          "Use a PAN ending in W and poll after one second.",
          "Failure",
        ),
      ],
      404: [missingApplication, missingAttempt],
    },
  ),
  checkOnboardingGstin: onboardingWrite(
    {},
    {
      sections: {
        business: { name: "Fictional Retail", category: "Retail", gstin: "29XXXXXX123A1Z0" },
      },
      gstinCheck: {
        gstin: "29XXXXXX123A1Z0",
        status: "inactive",
        legalName: "Fictional Retail Services",
      },
    },
    "Save the business section with a GSTIN ending in 0, then verify it.",
    { version: 2 },
  ),
  lookupOnboardingPincode: onboardingRead(
    { pincode: "560001" },
    {
      pincode: "560001",
      state: "Karnataka",
      district: "Fictional East",
      tehsils: ["Cedar", "Juniper"],
    },
    "Use the published simulator pincode.",
    { 404: error(404, "NOT_FOUND", "Pincode not found", "Use 777777.") },
  ),
  lookupOnboardingIfsc: onboardingRead(
    { ifsc },
    { ifsc, bank: bankName, branch: "Main Branch" },
    "Use the fictional DMT IFSC fixture.",
    { 404: error(404, "NOT_FOUND", "IFSC not found", "Use FICT0000099.") },
  ),
  startOnboardingBankCheck: onboardingWrite(
    onboardingOcrFields,
    { bankCheck: onboardBank },
    "Confirm an account ending in 1.",
  ),
  getOnboardingBankCheck: onboardingRead(
    attemptPath,
    onboardBankFailed,
    "Check an account ending in 3, then poll after one second.",
    {
      200: [
        outcome(
          { ...onboardBankFailed, status: "pending", failureCode: null },
          "Poll for an account ending in 2, 3 or 5 before the partner finishes.",
          "Pending",
        ),
        outcome(onboardBank, "Check an account ending in 1 and poll its attempt.", "Success"),
        outcome(
          onboardBankFailed,
          "Check an account ending in 3 and poll after one second.",
          "Failure",
        ),
      ],
      404: [missingApplication, missingAttempt],
    },
  ),
  acceptOnboardingBankMismatch: onboardingWrite(
    { attemptId, consent: true },
    {
      bankCheck: {
        ...onboardBank,
        accountMasked: "XXXXXXXX4564",
        returnedName: "Asha Fictional",
        nameMatch: "mismatch",
        score: 45,
        mismatchAcceptedAt: now,
      },
    },
    "Verify an account ending in 4, then accept the mismatch for its attempt ID.",
    { version: 2 },
  ),
  runOnboardingBankOcr: onboardingWrite(
    { documentId: onboardingDoc.documentId },
    {
      documents: [onboardingDoc],
      bankOcr: {
        documentId: onboardingDoc.documentId,
        status: "success",
        fields: onboardingOcrFields,
      },
    },
    "Use a registered bank proof whose SHA-256 does not end in f.",
    { version: 2 },
  ),
  consentOnboardingAgreement: onboardingWrite(
    { termsVersion: onboardTerms.termsVersion, consent: true },
    {
      agreementConsent: onboardTerms,
    },
    "Complete required sections, checks and evidence before accepting terms.",
    { version: 12 },
  ),
  generateOnboardingAgreement: onboardingWrite(
    {},
    onboardSignBase,
    "Generate the PDF after recording consent.",
    { version: 13 },
  ),
  getOnboardingAgreement: onboardingRead(
    { ...applicationPath, documentId: onboardingFile.documentId },
    onboardingFile,
    "Read the current application agreement document ID.",
    { 404: [missingApplication, missingReviewDocument] },
  ),
  startOnboardingEsign: onboardingWrite(
    { returnUrl: "https://portal.example.test/onboarding/return/esign" },
    { ...onboardSignBase, esign: onboardEsign },
    "Generate the current agreement PDF first, then pass returnUrl.",
    { version: 14 },
  ),
  getOnboardingEsign: onboardingRead(
    attemptPath,
    onboardSigned,
    "Poll a successful hosted signature attempt.",
    {
      200: [
        outcome(onboardEsign, "Poll before the simulated partner finishes.", "Pending"),
        outcome(onboardSigned, "Poll the default attempt after one second.", "Success"),
        outcome(
          { ...onboardEsign, status: "cancelled", failureCode: "CANCELLED" },
          "Poll the first attempt for a mobile ending in 8 after one second.",
          "Cancelled",
        ),
      ],
      404: [missingApplication, missingAttempt],
    },
  ),
  submitOnboardingApplication: onboardingWrite(
    {},
    {
      ...onboardSignBase,
      esign: onboardSigned,
      documents: [signedAgreement],
      status: "submitted",
      reviewId,
      reviewStatus: "pending",
    },
    "Complete the draft and sign the agreement, then submit at the latest version.",
    {
      version: 16,
      responses: {
        422: {
          ...error(
            422,
            "ONBOARDING_INCOMPLETE",
            "Complete the required onboarding steps",
            "Submit a ready draft before recording terms consent and completing eSign.",
          ),
          body: {
            ...error(422, "ONBOARDING_INCOMPLETE", "Complete the required onboarding steps", "")
              .body,
            required: ["agreement_consent", "signed_agreement"],
          },
        },
      },
    },
  ),
};

// Drafts 31–39. Some operations share one OpenAPI error set; a status the simulator never
// returns for an operation is marked `declared` instead of an invented wire example.
const declared = {
  declaredOnly:
    "OpenAPI declares this status, but the simulator never returns it for this operation, so there is no wire example. Confirm whether Core needs it (see [questions](../CORE_CONTRACT.md#open-questions-for-java)).",
};
const unused = (...statuses) => Object.fromEntries(statuses.map((status) => [status, declared]));
const badAgent = invalid("Use a non-UUID agent ID.");

const chunkId = "3c9e7a51-6b2d-4f08-9a14-5d7e2c8b1f63";
const intentId = "b81f2c6d-4e7a-4d39-8c05-a2e9f6b3d710";
const intentPath = { agentId, intentId };
const qrRef = "5f2a8c1e-9d34-4b67-a0e2-7c1d9b4f3a86";
const qrCreate = { clientRef: qrRef, amount: 100000, payable: 100500 };
const qrPending = {
  id: qrRef,
  clientRef: qrRef,
  amount: 100000,
  fee: 500,
  payable: 100500,
  commission: 0,
  status: "pending",
  reason: null,
  qrPayload:
    "upi://pay?pa=5f2a8c1e@simbank&pn=Fictional%20Merchant&tr=5f2a8c1e-9d34-4b67-a0e2-7c1d9b4f3a86&am=1005.00&cu=INR&tn=Merchant%20payment",
  expiresAt: "2026-11-21T09:02:00.000Z",
  utr: null,
  walletCredit: null,
  createdAt: now,
  updatedAt: now,
  paidAt: null,
  completedAt: null,
};
const qrPaid = {
  ...qrPending,
  status: "success",
  utr: "UPI000000000043",
  walletCredit: 100000,
  updatedAt: later,
  paidAt: later,
  completedAt: later,
};

const renewalId = "0e5b9d3f-6a2c-4d81-9b7e-4f1a8c6d2e93";
const customerId = "c2e8f4a6-1b9d-4c73-8e5a-3f7b0d6a9c14";
const customerPath = { agentId, customerId };
const pgVerificationId = "e9a1c5d3-7f2b-4a68-9c4e-0b8d3f6a2e71";
const pgCustomer = {
  id: customerId,
  mobile,
  status: "verified",
  name: "Ravi Fictional",
  email: "customer@example.test",
  digiLockerVerified: true,
};
const pgNewCustomer = {
  ...pgCustomer,
  status: "otp_required",
  name: null,
  email: null,
  digiLockerVerified: false,
};
const pgOtpChallenge = { otpRef, expiresAt: expiry, resendAvailableAt: "2026-11-21T09:00:30.000Z" };
const pgPayIntent = {
  amount: 100000,
  category: "UTILITY",
  expectedFee: 500,
  accountId: settlementAccountId,
  bin: "400000",
  last4: "1111",
};
const pennyDropInput = { accountNumber, ifsc, accountType: "savings" };
const pgVerification = {
  ...pennyDropInput,
  verificationId: pgVerificationId,
  holderName: verifiedName,
  bankName,
  expiresAt: expiry,
};
const pgSavedAccount = {
  ...pgActive,
  accountNumber,
  bankName,
  accountType: "savings",
};
const pgCustomerMissing = error(
  404,
  "PG_CUSTOMER_NOT_FOUND",
  "Customer not found",
  "Use a customer ID that this agent did not create with the lookup.",
);
const pgCustomerState = (scenario) =>
  error(409, "PG_CUSTOMER_STATE", "Complete the required customer step", scenario);
const pgIfscMissing = error(
  422,
  "PG_IFSC_NOT_FOUND",
  "IFSC not found",
  "Use a well-formed IFSC outside the simulator directory, such as `ABCD0000001`.",
);
const pgPennyDropFailed = error(
  422,
  "PG_PENNY_DROP_FAILED",
  "The bank could not verify the account",
  "Use an account number ending 00.",
);
const pgOtpExpired = error(
  409,
  "PG_OTP_EXPIRED",
  "Request a new OTP",
  "Use an unknown, replaced or expired `otpRef`.",
);
const pgOtpLimit = error(
  429,
  "PG_OTP_LIMIT",
  "OTP attempt limit reached",
  "Submit three wrong OTPs for the same `otpRef`, then try again.",
);
const pgOtpSendLimit = error(
  429,
  "PG_OTP_LIMIT",
  "OTP send limit reached",
  "Send three OTPs for the same purpose within ten minutes, then ask for a fourth.",
);
const pgOtpCooldown = error(
  429,
  "PG_OTP_COOLDOWN",
  "Wait before requesting another OTP",
  "Ask for a second OTP within 30 seconds of the first.",
);
const pgSettlementInput = { accountId: settlementAccountId, amount: 100000 };
const pgSettlementQuote = {
  ...pgSettlementInput,
  serviceFee: 1000,
  gst: 180,
  totalCharges: 1180,
  debitAmount: 101180,
  availableBalance: 500000,
};
const pgSettlement = {
  ...pgSettlementQuote,
  accountNumber,
  holderName: verifiedName,
  bankName,
  ifsc,
  accountType: "savings",
  id: txId,
  status: "success",
  createdAt: now,
};
const pgFunded =
  "Fund the PG wallet with a hosted top-up (`createPgTopUp`, then confirm the hosted page).";
const pgLowBalance = error(
  422,
  "INSUFFICIENT_BALANCE",
  "PG wallet balance is too low",
  "Leave the PG wallet balance below the amount plus charges.",
);
const reportQuery = { from: "2026-11-01", to: "2026-11-21" };
const reportPath = { agentId, reportId: "settle-history" };
const reportHeader = [
  "Settlement ID",
  "Completed at (UTC)",
  "Amount (INR)",
  "Service fee (INR)",
  "GST (INR)",
  "Wallet debit (INR)",
  "Account number",
  "Account holder",
  "Bank",
  "IFSC",
  "Account type",
];
const reportRow = [
  txId,
  now,
  "1000.00",
  "10.00",
  "1.80",
  "1011.80",
  accountNumber,
  verifiedName,
  bankName,
  ifsc,
  "savings",
];
const reportMissing = error(
  404,
  "PG_REPORT_NOT_FOUND",
  "Report not found",
  "Use a report ID that is not in the catalogue.",
);
const reportSearchInvalid = error(
  422,
  "PG_REPORT_SEARCH_INVALID",
  "Choose a report search field and value",
  "Send `searchField` without `search`, or a field the report does not list.",
);

const bbpsConsentText =
  "I confirm that I am authorized to collect and submit Bharat Bill Payment System (BBPS) bill payments on behalf of customers and agree to BBPS operating guidelines.";
const complaintId = "d4b7e1a9-2c58-4f63-9e0a-6b3c8d2f7e15";
const complaint = {
  id: complaintId,
  complaintRef: "CMP-D4B7E1A9",
  transactionId: txId,
  disposition: "TXN_NOT_CREDITED",
  dispositionLabel: "Amount debited but biller has not updated payment",
  description: "Customer paid but the biller still shows the bill as due.",
  status: "open",
  resolution: null,
  createdAt: now,
  updatedAt: now,
};

const slipId = "a7c3e9f1-5b2d-4e86-b4a0-1d9f6c3e8b27";
const settlementCheck = {
  agentId,
  accountNumber,
  ifsc,
  verificationRef: txId,
  holderName: "Ravi Fictional",
};
const manualAccount = {
  agentId,
  accountNumber,
  ifsc,
  holderName: "Ravi Fictional",
  bankName,
  slipId,
};
const creditEditRef = "7f4b1d8e-3a6c-4e92-b5d1-8c0a7e3f9b46";
const creditEdit = {
  agentId,
  clientRef: creditEditRef,
  depositDate: "2026-11-21",
  utr: "UTR998877",
};

const impsSender = { mobile, service: "SENDER_TRANSFER" };
const impsProfile = {
  firstName: "Asha",
  lastName: "Rao",
  dob: "1990-04-12",
  gender: "female",
  pincode: "110001",
  stateName: "Delhi",
  address1: "12 Example Road",
  district: "Fictional Central",
  city: "New Delhi",
  documentType: "aadhaar",
};
const impsBeneficiary = {
  id: beneficiaryId,
  bankName,
  accountNumber,
  ifsc,
  nickname: "Ravi savings",
  holderName: verifiedName,
  status: "active",
};
const impsFound = {
  status: "found",
  name: "Asha Rao",
  mobile,
  profile: { ...impsProfile, idLast4: "0124" },
  remainingDailyLimit: 2500000,
  dailyLimit: 2500000,
  beneficiaries: [impsBeneficiary],
};
const impsVerificationId = "f3b6d9a2-8c1e-4f57-a3b0-9e2d5c7a4f18";
const impsPennyInput = {
  ...impsSender,
  bankName,
  accountNumber,
  ifsc,
  nickname: "Ravi savings",
  expectedCharges: 236,
  clientRef,
};
const impsVerified = {
  bankName,
  accountNumber,
  ifsc,
  nickname: "Ravi savings",
  fee: 200,
  gst: 36,
  totalCharges: 236,
  verificationId: impsVerificationId,
  holderName: verifiedName,
  expiresAt: expiry,
};
const impsQuoteInput = { ...impsSender, beneficiaryId, amount: 100000 };
const impsQuote = {
  fee: 1000,
  gst: 180,
  totalCharges: 1180,
  amount: 100000,
  debitAmount: 101180,
  remainingDailyLimit: 2500000,
};
const impsTransferId = "1e7c4a9b-3d6f-4b28-8a51-c0f9e2b7d364";
const impsTransferInput = {
  ...impsQuoteInput,
  nickname: "Ravi savings",
  expectedCharges: 1180,
  isMerchantOtp: false,
  otpRef,
  clientRef,
};
const impsTransfer = {
  ...impsQuote,
  id: impsTransferId,
  service: "SENDER_TRANSFER",
  mobile,
  beneficiary: impsBeneficiary,
  nickname: "Ravi savings",
  status: "success",
  reason: null,
  createdAt: now,
};
const impsReady =
  "Register the sender, verify and confirm the beneficiary, fund the PG wallet, then send and verify a transfer OTP for the same details.";
const impsSenderMissing = error(
  404,
  "SENDER_NOT_FOUND",
  "PG sender unavailable",
  "Use a mobile that this agent has not registered or unlocked with a view OTP.",
);
const impsBeneficiaryMissing = error(
  404,
  "BENEFICIARY_NOT_FOUND",
  "Beneficiary unavailable",
  "Use an unknown, inactive or other sender's beneficiary ID.",
);
const impsChargesChanged = error(
  422,
  "QUOTE_INVALID",
  "Charges changed",
  "Send `expectedCharges` that differ from the current quote.",
);
const impsAmount = error(
  422,
  "AMOUNT_OUT_OF_RANGE",
  "Amount outside the configured PG limits",
  "Send less than ₹100, more than ₹5,000, or more than the sender's remaining daily limit.",
);
const pgTransferLow = error(
  422,
  "INSUFFICIENT_BALANCE",
  "Insufficient PG balance",
  "Leave the PG wallet balance below the amount to debit.",
);
const transferConflict = error(
  409,
  "IDEMPOTENCY_CONFLICT",
  "PG transfer details changed",
  "Reuse the clientRef with a different body.",
);
const intraInput = { recipientId: otherId, amount: 100000, customBasisPoints: 50 };
const intraParty = { id: otherId, name: "Asha Fictional", mobile: "9000000010", zone: "DL" };
const intraQuote = {
  ...intraInput,
  fixedBasisPoints: 20,
  fixedCharge: 200,
  customCharge: 500,
  finalAmount: 99300,
  balance: 500000,
};
const intraTransfer = {
  ...intraQuote,
  id: "6a9d2f4c-8e1b-4c37-9f60-b5e3a7d1c829",
  recipient: intraParty,
  status: "success",
  createdAt: now,
};
const recipientInvalid = error(
  422,
  "PG_RECIPIENT_INVALID",
  "Agent unavailable",
  "Use a mobile or ID that is not an active sub-agent or approved agent.",
);
const selfTransfer = error(
  422,
  "PG_SELF_TRANSFER",
  "Choose a different agent",
  "Use the sending agent's own mobile or ID.",
);
const interAgent = { ...intraParty, balance: 250000, relationship: "sub_agent" };
const interPushId = "9b4e7c2a-5f1d-4a86-b3c9-e0a6d8f2b571";
const interPush = {
  id: interPushId,
  counterparty: intraParty,
  amount: 50000,
  mode: "push",
  originalTransferId: null,
  remaining: 50000,
  status: "success",
  createdAt: now,
};
const topUpId = "8e3a6c9f-2b5d-4f17-a8e4-d1b7c0f5a396";
const topUpInput = {
  amount: 100000,
  returnUrl: "https://portal.v2.localhost:8443/pg/add-funds/return",
  clientRef,
};
const topUp = {
  id: topUpId,
  amount: 100000,
  status: "pending",
  redirectUrl: "http://127.0.0.1:3201/_sim/pg/top-up/4c1f8a3e-6d9b-4b25-9e70-a3d5f2c8b614",
  expiresAt: "2026-11-21T09:03:00.000Z",
  createdAt: now,
  completedAt: null,
};
const transferCreate = (body) =>
  request({ path: agentPath, body, headers: { "Idempotency-Key": body.clientRef } });

const laterExamples = {
  // Draft 39: DMT, AePS and merchant QR parity.
  getDmtConfig: entry(request(), {
    200: outcome(
      {
        splitEnabled: true,
        chunkAmount: 500000,
        requiredSenderFields: ["address", "dateOfBirth", "pincode"],
      },
      "Read the configuration. Large transfers split into chunks of at most `chunkAmount`.",
    ),
    ...unused(403, 404, 409, 422),
  }),
  listDmtBanks: entry(request(), {
    200: outcome(
      {
        items: [
          { name: "Fictional Bank", ifscPrefix: "FICT" },
          { name: "Sample Co-operative Bank", ifscPrefix: "SAMP" },
          { name: "Demo Bank of India", ifscPrefix: "DEMO" },
        ],
      },
      "Read the bank master. The portal fills the IFSC prefix from the chosen bank.",
    ),
    ...unused(403, 404, 409, 422),
  }),
  getDmtChunk: entry(readPath({ agentId, clientRef, chunkId }), {
    200: outcome(
      {
        id: chunkId,
        amount: 500000,
        fee: 5000,
        reference: bankRef,
        state: "success",
        reasonCode: null,
        completedAt: later,
      },
      "Create a split DMT transfer above ₹5,000 and read one of the chunk IDs on its result.",
    ),
    404: error(
      404,
      "NOT_FOUND",
      "Transfer chunk not found",
      "Use a chunk ID that is not on this agent's transfer.",
    ),
    422: invalid("Use a non-UUID chunk ID."),
    ...unused(403, 409),
  }),
  getAepsLimits: entry(request(), {
    200: outcome(
      { minAmount: 10000, maxAmount: 1000000, step: 5000, bankSteps: { 900002: 10000 } },
      "Read the limits. A bank in `bankSteps` overrides the default step.",
    ),
    ...unused(403, 404, 409, 422),
  }),
  startAepsIntent: entry(
    bodyRequest(
      { kind: "withdrawal", iin: "900002", customerMobile: mobile, amount: 100000 },
      agentPath,
    ),
    {
      200: outcome(
        {
          intentId,
          customerOtpRequired: true,
          perTxn2faRequired: false,
          ekycRequired: false,
          expiresAt: "2026-11-21T09:10:00.000Z",
        },
        "Start a withdrawal at IIN 900002, which requires a customer OTP. The intent lasts ten minutes.",
      ),
      422: [
        error(
          422,
          "AMOUNT_OUT_OF_RANGE",
          "Amount is outside AePS bank limits",
          "Send an amount below ₹100, above ₹10,000 or off the bank's step.",
        ),
        error(422, "VALIDATION_ERROR", "Unknown AePS bank", "Use an IIN outside the bank list."),
      ],
      ...unused(403, 404, 409),
    },
    "IIN 900002 and 900004 require a customer OTP for withdrawals and Aadhaar Pay. IIN 900003 and 900004 require agent capture on each transaction. IIN 900004 requires one-time agent eKYC.",
  ),
  proveAepsIntent: entry(
    bodyRequest({ action: "verify_otp", otp: "123456" }, intentPath),
    {
      200: outcome({ accepted: true }, "Send `send_otp` first, then verify with OTP `123456`."),
      422: [
        error(
          422,
          "AEPS_INTENT_REQUIRED",
          "Start a new AePS intent",
          "Use an unknown, expired or already used intent.",
        ),
        error(
          422,
          "OTP_INVALID",
          "Customer OTP is invalid",
          "Verify before sending the OTP, use a wrong OTP, or exceed five attempts.",
        ),
        error(
          422,
          "KYC_FAILED",
          "Agent eKYC failed",
          "Send `ekyc` on an IIN 900004 intent with a PID block whose qScore is below 40.",
        ),
        error(
          422,
          "VALIDATION_ERROR",
          "OTP is not required for this intent",
          "Send an OTP action on an intent whose bank needs no customer OTP.",
        ),
      ],
      ...unused(403, 404, 409),
    },
    undefined,
    [
      {
        title: "Send the customer OTP",
        request: bodyRequest({ action: "send_otp" }, intentPath),
        status: 200,
        body: { accepted: true },
        scenario: "Repeated sends reuse the same challenge.",
      },
      {
        title: "Agent eKYC",
        request: bodyRequest({ action: "ekyc", ...capture }, intentPath),
        status: 200,
        body: { accepted: true },
        scenario: "Start an intent at IIN 900004 and send a PID block with qScore 40 or more.",
      },
    ],
  ),
  getDynamicQrLimits: entry(readPath(agentPath), {
    200: outcome(
      { minAmount: 10000, maxAmount: 1000000, step: 100, qrValiditySeconds: 120, fee: 500 },
      "Read the merchant QR limits and flat fee.",
    ),
    403: upiDisabled,
    422: badAgent,
    ...unused(404, 409),
  }),
  createDynamicQr: entry(
    request({ path: agentPath, body: qrCreate, headers: { "Idempotency-Key": qrRef } }),
    {
      200: outcome(qrPending, "Replay the same clientRef and body."),
      201: outcome(
        qrPending,
        "Send `payable` equal to amount plus the ₹5 fee. The QR ID equals the clientRef.",
      ),
      403: upiDisabled,
      409: error(
        409,
        "IDEMPOTENCY_CONFLICT",
        "Idempotency conflict",
        "Reuse the clientRef with another amount.",
      ),
      422: [
        error(
          422,
          "AMOUNT_OUT_OF_RANGE",
          "Amount is outside the allowed limits",
          "Send an amount below ₹100 or above ₹10,000.",
        ),
        error(
          422,
          "QUOTE_INVALID",
          "The fee changed; request a new quote",
          "Send a `payable` that is not amount plus the current fee.",
        ),
      ],
      503: unavailable,
      ...unused(404),
    },
    "The customer pays the QR outside Core. Poll `getDynamicQr`; a paid QR credits the amount to the agent wallet.",
  ),
  listDynamicQr: entry(readQuery({ from: "2026-11-21", to: "2026-11-21" }, agentPath), {
    200: outcome(
      { items: [qrPaid], nextCursor: null },
      "Use the IST creation date. The list shows successful payments only.",
    ),
    422: invalid("Select dates more than 31 days apart."),
    ...unused(403, 404, 409),
  }),
  getDynamicQr: entry(readPath({ agentId, id: qrRef }), {
    200: outcome(qrPaid, "Read a QR after the simulated customer payment."),
    404: error(
      404,
      "UPI_COLLECTION_NOT_FOUND",
      "Collection not found",
      "Use an ID that is not one of this agent's merchant QRs.",
    ),
    422: invalid("Use a non-UUID QR ID."),
    ...unused(403, 409),
  }),

  // Draft 32: lookups by client reference after an unknown outcome.
  findNetworkTransfer: entry(readPath({ agentId, clientRef }), {
    200: outcome(netTransfer, "Look up a transfer the agent sent or received."),
    404: error(
      404,
      "NETWORK_TRANSFER_NOT_FOUND",
      "Transfer not found",
      "Use a clientRef that is unknown or belongs to another agent's transfer.",
    ),
    422: invalid("Use a non-UUID clientRef."),
  }),
  findCmsPayment: entry(readPath({ agentId, clientRef }), {
    200: outcome(cmsPaid, "Look up a CMS payment by the clientRef sent on submit."),
    404: error(
      404,
      "CMS_PAYMENT_NOT_FOUND",
      "Payment not found",
      "Use an unknown clientRef or another agent's.",
    ),
    422: invalid("Use a non-UUID clientRef."),
  }),
  findLicPayment: entry(readPath({ agentId, clientRef }), {
    200: outcome(licPaid, "Look up an LIC payment by the clientRef sent on submit."),
    404: error(
      404,
      "LIC_PAYMENT_NOT_FOUND",
      "Payment not found",
      "Use an unknown clientRef or another agent's.",
    ),
    422: invalid("Use a non-UUID clientRef."),
  }),
  findPgPayment: entry(readPath({ agentId, clientRef }), {
    200: outcome(pgPaid, "Look up a PG payment by the clientRef sent on session creation."),
    404: error(
      404,
      "PG_PAYMENT_NOT_FOUND",
      "Payment not found",
      "Use an unknown clientRef or another agent's.",
    ),
    422: invalid("Use a non-UUID clientRef."),
  }),

  // Draft 33: settlement accounts and credit edits.
  checkSettlementAccount: entry(bodyRequest(settlementCheck), {
    200: [
      outcome(
        { otpFlag: 0, verifiedName },
        settlementVerify + " Send a holder name that matches the verified name.",
        "Name matches",
      ),
      outcome(
        { otpFlag: 1, verifiedName },
        settlementVerify + " Send a different holder name; the BFF then asks for an OTP.",
        "Name differs",
      ),
    ],
    422: badVerification,
  }),
  addManualSettlementAccount: entry(bodyRequest(manualAccount), {
    201: outcome(
      {
        id: settlementAccountId,
        bankName,
        ifsc,
        accountMasked: "XXXXXX4567",
        holderName: "Ravi Fictional",
        status: "pending",
        addedAt: now,
        payoutAllowedAt: null,
        deletedAt: null,
      },
      "Submit a new account with a fresh slip ID. Replaying the same slip returns the same account. Decide it with `/_sim/settlement/accounts/{id}/decision`.",
    ),
    409: [
      error(
        409,
        "IDEMPOTENCY_CONFLICT",
        "Slip already used for another account",
        "Reuse the slip ID with other account details.",
      ),
      error(
        409,
        "ACCOUNT_EXISTS",
        "Settlement account already exists",
        "Submit an account number and IFSC that are already active or pending.",
      ),
      error(
        409,
        "ACCOUNT_LIMIT",
        "Three settlement accounts allowed",
        "Submit a fourth account while three are active or pending.",
      ),
    ],
    422: error(
      422,
      "BANK_IFSC_MISMATCH",
      "IFSC does not belong to the selected bank",
      "Send a bank name that does not own the IFSC.",
    ),
  }),
  listSettlementBanks: entry(request(), {
    200: outcome(
      {
        items: [
          { id: "DEMO", name: "Demo Bank of India" },
          { id: "FICT", name: "Fictional Bank" },
          { id: "SAMP", name: "Sample Co-operative Bank" },
        ],
      },
      "Read the bank directory.",
    ),
  }),
  listSettlementBankStates: entry(readPath({ bankId: "FICT" }), {
    200: outcome(
      {
        items: [
          { id: "DELHI", name: "Delhi" },
          { id: "MAHARASHTRA", name: "Maharashtra" },
        ],
      },
      "Use a bank ID from the directory. An unknown bank returns an empty list.",
    ),
    422: invalid("Use a lowercase bank ID."),
  }),
  listSettlementBankDistricts: entry(readPath({ bankId: "FICT", stateId: "DELHI" }), {
    200: outcome(
      { items: [{ id: "NEW_DELHI", name: "New Delhi" }] },
      "Use bank and state IDs from the directory.",
    ),
    422: invalid("Use a lowercase state ID."),
  }),
  listSettlementBankBranches: entry(
    readPath({ bankId: "FICT", stateId: "DELHI", districtId: "NEW_DELHI" }),
    {
      200: outcome(
        { items: [{ id: "FICT0000001", name: "Main Branch", ifsc: "FICT0000001" }] },
        "Use bank, state and district IDs from the directory.",
      ),
      422: invalid("Use a lowercase district ID."),
    },
  ),
  updateCreditRequest: entry(
    request({
      path: { id: creditId },
      body: creditEdit,
      headers: { "Idempotency-Key": creditEditRef },
    }),
    {
      204: outcome(
        undefined,
        "Edit a pending bank credit request. Replaying the same key and body also returns 204.",
      ),
      404: error(
        404,
        "TRANSACTION_NOT_FOUND",
        "Credit request not found",
        "Use an unknown ID or another agent's credit request.",
      ),
      409: [
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency conflict",
          "Reuse the edit clientRef with another request or body.",
        ),
        error(
          409,
          "ALREADY_DECIDED",
          "Credit request already decided",
          "Edit a request that is already approved or rejected.",
        ),
        error(
          409,
          "DUPLICATE_UTR",
          "Reference already used for this account",
          "Send a UTR that another pending or approved request uses for the same account.",
        ),
      ],
      422: error(
        422,
        "VALIDATION_ERROR",
        "Bank transfers require a UTR",
        "Send `utr: null` on a bank transfer request.",
      ),
      503: unavailable,
    },
    "The edit `clientRef` is a new UUID, distinct from the original request's reference.",
  ),

  // Draft 35: recharge, BBPS and insurance additions.
  listOttPlans: entry(readQuery({ operatorCode: "STREAM_PLUS" }), {
    200: outcome(
      {
        items: [
          {
            id: "STREAM_PLUS_OTT_1",
            category: "monthly",
            amount: 14900,
            validity: "30 days",
            description: "Ad-free HD streaming on 1 screen",
          },
          {
            id: "STREAM_PLUS_OTT_2",
            category: "quarterly",
            amount: 39900,
            validity: "90 days",
            description: "Full HD streaming on 2 screens",
          },
        ],
        version: "sim-1",
      },
      "Use an OTT operator code. An unknown operator returns an empty list.",
    ),
    422: invalid("Send a lowercase operator code."),
  }),
  getDthCustomerInfo: entry(bodyRequest({ operatorCode: "DEMO_DTH", number: "3012345678" }), {
    200: outcome(
      {
        operatorCode: "DEMO_DTH",
        number: "3012345678",
        customerName: "Asha Rao",
        balance: 24500,
        nextDueDate: "2026-12-01",
        planName: "Family HD Pack",
        status: "active",
      },
      "Use a DTH operator code and a subscriber number that does not end 0000.",
    ),
    404: error(
      404,
      "CUSTOMER_NOT_FOUND",
      "Subscriber details not found",
      "Use a subscriber number ending 0000.",
    ),
    422: error(422, "VALIDATION_ERROR", "Unknown DTH operator", "Use a non-DTH operator code."),
  }),
  getBbpsConsent: entry(readPath(agentPath), {
    200: outcome(
      { status: "pending", message: bbpsConsentText, acceptedAt: null },
      "Read the consent of an agent that has not accepted it.",
    ),
  }),
  submitBbpsConsent: entry(bodyRequest({ accepted: true }, agentPath), {
    200: outcome(
      { status: "accepted", message: bbpsConsentText, acceptedAt: now },
      "Accept the consent. Accepting again refreshes the timestamp.",
    ),
    422: invalid("Send `accepted: false`."),
  }),
  listBbpsComplaintReasons: entry(request(), {
    200: outcome(
      {
        items: [
          { code: "TXN_NOT_CREDITED", label: "Amount debited but biller has not updated payment" },
          { code: "DUPLICATE_DEBIT", label: "Customer charged twice for the same bill" },
          { code: "WRONG_ACCOUNT", label: "Payment posted to an incorrect consumer account" },
          { code: "DELAYED_CONFIRMATION", label: "Confirmation pending beyond expected SLA" },
        ],
      },
      "Read the complaint dispositions.",
    ),
  }),
  raiseBbpsComplaint: entry(
    bodyRequest(
      {
        transactionId: txId,
        disposition: "TXN_NOT_CREDITED",
        description: complaint.description,
      },
      agentPath,
    ),
    {
      201: outcome(complaint, "Raise a complaint for a successful BBPS payment of this agent."),
      404: error(
        404,
        "TRANSACTION_NOT_FOUND",
        "BBPS transaction not found",
        "Use an ID that is not one of this agent's BBPS payments.",
      ),
      409: [
        error(
          409,
          "COMPLAINT_NOT_ALLOWED",
          "Complaints can only be raised for successful BBPS transactions",
          "Use a pending or failed BBPS payment.",
        ),
        error(
          409,
          "COMPLAINT_ALREADY_EXISTS",
          "A complaint has already been raised for this transaction",
          "Raise a second complaint for the same payment.",
        ),
      ],
      422: error(
        422,
        "VALIDATION_ERROR",
        "Invalid complaint disposition",
        "Send a disposition code that is not in the reason list.",
      ),
    },
  ),
  listBbpsComplaints: entry(readQuery({ status: "open", limit: 25 }, agentPath), {
    200: outcome(
      { items: [complaint], nextCursor: null },
      "List this agent's complaints, newest first.",
    ),
    422: error(
      422,
      "VALIDATION_ERROR",
      "Invalid complaint cursor",
      "Send a cursor that is not one of this agent's complaint IDs.",
    ),
  }),
  listInsurancePartners: entry(request(), {
    200: outcome(
      {
        items: [
          { code: "zopper", name: "Zopper", countdownSeconds: 5 },
          { code: "insurancedekho", name: "InsuranceDekho", countdownSeconds: 5 },
          { code: "gibl", name: "GIBL", countdownSeconds: 5 },
        ],
      },
      "Read the renewal partners and the countdown before redirect.",
    ),
  }),
  getInsuranceRenewalRedirect: entry(readPath({ agentId, id: renewalId }), {
    200: outcome(
      {
        id: renewalId,
        partner: "zopper",
        partnerName: "Zopper",
        vehicleNumber: "DL01AB1234",
        redirectUrl:
          "https://sandbox.zopper.example.com/renew?policy=10000000001&vehicle=DL01AB1234",
      },
      "Use a renewal ID returned by `listInsuranceRenewals` for this agent.",
    ),
    404: error(
      404,
      "RENEWAL_NOT_FOUND",
      "Insurance renewal not found",
      "Use a renewal ID that is not in this agent's list.",
    ),
    422: invalid("Use a non-UUID renewal ID."),
  }),

  // Draft 36: PG Settle Now customers, accounts, wallet, stats and reports.
  lookupPgIfsc: entry(bodyRequest({ ifsc }, agentPath), {
    200: outcome({ ifsc, bankName }, "Use an IFSC in the simulator directory."),
    422: [pgIfscMissing, invalid("Send a lowercase IFSC.")],
    ...unused(404),
  }),
  verifyPgBankAccount: entry(bodyRequest(pennyDropInput, agentPath), {
    200: outcome(
      pgVerification,
      "Verify an account number that does not end 00. The verification lasts five minutes.",
    ),
    422: [pgIfscMissing, pgPennyDropFailed],
    ...unused(404),
  }),
  lookupPgCustomer: entry(bodyRequest({ mobile }, agentPath), {
    200: [
      outcome(pgNewCustomer, "Look up a new mobile; Core creates the customer.", "New customer"),
      outcome(
        pgCustomer,
        "Look up a customer that finished the OTP and DigiLocker steps.",
        "Verified customer",
      ),
    ],
    422: invalid("Send a mobile that does not start with 6 to 9."),
  }),
  sendPgCustomerOtp: entry(
    bodyRequest({ purpose: "onboarding" }, customerPath),
    {
      200: outcome(
        pgOtpChallenge,
        "Send an onboarding OTP to a customer whose mobile is unverified.",
      ),
      404: pgCustomerMissing,
      409: [
        pgCustomerState(
          "Send an onboarding OTP to a verified mobile, or a payment OTP before DigiLocker.",
        ),
        error(
          409,
          "PG_EMAIL_REQUIRED",
          "Add the customer email first",
          "Send a payment OTP to a verified customer without an email.",
        ),
      ],
      422: invalid("Send `purpose: payment` without an intent."),
      429: [pgOtpSendLimit, pgOtpCooldown],
    },
    "A payment OTP binds the intent. The session creation must use the same account, amount, category, card and fee.",
    [
      {
        title: "Payment OTP",
        request: bodyRequest({ purpose: "payment", intent: pgPayIntent }, customerPath),
        status: 200,
        body: pgOtpChallenge,
        scenario: "Send to a verified customer with an email and an active account.",
      },
    ],
  ),
  verifyPgCustomerOtp: entry(bodyRequest({ otpRef, otp: "123456" }, customerPath), {
    200: outcome(
      { customer: { ...pgNewCustomer, status: "kyc_required" }, otpRef },
      "Verify an onboarding OTP with `123456`. The customer moves to DigiLocker.",
    ),
    404: pgCustomerMissing,
    409: pgOtpExpired,
    422: wrongOtp,
    429: pgOtpLimit,
  }),
  startPgCustomerKyc: entry(
    bodyRequest({ returnUrl: "https://portal.v2.localhost:8443/pg/kyc/return" }, customerPath),
    {
      200: outcome(
        {
          redirectUrl: `http://127.0.0.1:3201/_sim/pg/digilocker/${otherId}`,
          expiresAt: "2026-11-21T09:10:00.000Z",
        },
        "Start DigiLocker for a customer with a verified mobile. An open session is reused.",
      ),
      404: pgCustomerMissing,
      409: pgCustomerState("Start DigiLocker before the OTP step, or after it is complete."),
      422: invalid("Send a relative return URL."),
    },
    "Core returns the customer to `returnUrl` with `customerId` added. There is no public route to complete the hosted step.",
  ),
  getPgCustomerKyc: entry(readPath(customerPath), {
    200: outcome(pgCustomer, "Poll after the customer completes the hosted DigiLocker page."),
    404: pgCustomerMissing,
    422: invalid("Use a non-UUID customer ID."),
  }),
  updatePgCustomerProfile: entry(
    request({ path: customerPath, body: { email: "customer@example.test" } }),
    {
      200: outcome(pgCustomer, "Set the email of a DigiLocker-verified customer."),
      404: pgCustomerMissing,
      409: pgCustomerState("Update a customer that has not completed DigiLocker."),
      422: invalid("Send an invalid email."),
    },
  ),
  listPgCustomerAccounts: entry(readPath(customerPath), {
    200: outcome({ items: [pgSavedAccount] }, "List the accounts of a verified customer."),
    404: pgCustomerMissing,
    409: pgCustomerState("List accounts before DigiLocker is complete."),
    422: invalid("Use a non-UUID customer ID."),
  }),
  addPgCustomerAccount: entry(bodyRequest({ verificationId: pgVerificationId }, customerPath), {
    200: outcome(
      pgSavedAccount,
      "Confirm a live penny-drop for this customer. Confirming it again returns the same account.",
    ),
    404: [
      pgCustomerMissing,
      error(
        404,
        "PG_ACCOUNT_NOT_FOUND",
        "Beneficiary not found",
        "Use a verification ID that is unknown or belongs to another customer.",
      ),
    ],
    409: [
      error(
        409,
        "PG_VERIFICATION_EXPIRED",
        "Run penny-drop again",
        "Confirm a verification more than five minutes old.",
      ),
      error(
        409,
        "PG_ACCOUNT_LIMIT",
        "Beneficiary limit reached",
        "Add an eleventh account for the same customer.",
      ),
      pgCustomerState("Add an account before DigiLocker is complete."),
    ],
    422: invalid("Send a non-UUID verification ID."),
  }),
  verifyPgCustomerBankAccount: entry(bodyRequest(pennyDropInput, customerPath), {
    200: outcome(pgVerification, "Verify an account for a DigiLocker-verified customer."),
    404: pgCustomerMissing,
    409: pgCustomerState("Verify an account before DigiLocker is complete."),
    422: [pgIfscMissing, pgPennyDropFailed],
  }),
  getPgWallet: entry(readPath(agentPath), {
    200: outcome({ balance: 500000, currency: "INR" }, pgFunded + " A new agent reads 0."),
    422: badAgent,
  }),
  quotePgSettlement: entry(bodyRequest(pgSettlementInput, agentPath), {
    200: outcome(
      pgSettlementQuote,
      pgFunded + " Quote a payout to an active account. The fee is 1% plus 18% GST.",
    ),
    404: pgMissingAccount,
    409: error(
      409,
      "PG_ACCOUNT_NOT_ACTIVE",
      "Choose an active penny-drop verified account",
      "Quote to an inactive account.",
    ),
    422: [
      error(
        422,
        "AMOUNT_OUT_OF_RANGE",
        "Amount outside PG payout limits",
        "Quote below ₹100 or above ₹2,00,000.",
      ),
      pgLowBalance,
    ],
  }),
  createPgSettlement: entry(
    request({
      path: agentPath,
      body: { ...pgSettlementInput, expectedCharges: 1180, clientRef },
      headers: { "Idempotency-Key": clientRef },
    }),
    {
      200: outcome(pgSettlement, "Replay the same clientRef and body."),
      201: outcome(
        pgSettlement,
        pgFunded +
          " Submit the quoted charges. `availableBalance` is the balance before the debit.",
      ),
      404: pgMissingAccount,
      409: [
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Settlement details changed",
          "Reuse the clientRef with another amount or account.",
        ),
        error(
          409,
          "PG_ACCOUNT_NOT_ACTIVE",
          "Choose an active penny-drop verified account",
          "Pay out to an inactive account.",
        ),
      ],
      422: [
        error(
          422,
          "QUOTE_INVALID",
          "Settlement charges have changed",
          "Send `expectedCharges` that differ from the quote.",
        ),
        pgLowBalance,
      ],
      503: unavailable,
    },
  ),
  getPgStats: entry(readQuery({ period: "daily" }, agentPath), {
    200: outcome(
      {
        period: "daily",
        from: "2026-11-21",
        to: "2026-11-21",
        totals: [
          { category: "TRAVEL", count: 0, amount: 0, fee: 0, settlementAmount: 0 },
          { category: "UTILITY", count: 1, amount: 100000, fee: 500, settlementAmount: 99500 },
          { category: "FASTAG", count: 0, amount: 0, fee: 0, settlementAmount: 0 },
          { category: "EDUCATION", count: 0, amount: 0, fee: 0, settlementAmount: 0 },
        ],
      },
      "Read today's successful payments by category (IST). `monthly` starts on the first of the month.",
    ),
    422: invalid("Send `period: weekly`."),
  }),
  listPgReports: entry(readPath(agentPath), {
    200: outcome(
      {
        items: [
          {
            id: "settle-history",
            label: "Settle History",
            filters: [
              { name: "from", label: "From date", type: "date", required: true },
              { name: "to", label: "To date", type: "date", required: true },
              {
                name: "searchField",
                label: "Search by",
                type: "select",
                required: false,
                options: [
                  { value: "id", label: "Settlement ID" },
                  { value: "accountNumber", label: "Account number" },
                ],
              },
              { name: "search", label: "Search value", type: "text", required: false },
            ],
          },
          {
            id: "ledger",
            label: "Ledger Report",
            filters: [
              { name: "from", label: "From date", type: "date", required: true },
              { name: "to", label: "To date", type: "date", required: true },
            ],
          },
        ],
      },
      "Read the catalogue. The simulator lists eleven reports; two are shown.",
    ),
    422: badAgent,
  }),
  getPgReport: entry(readQuery({ ...reportQuery, limit: 50 }, reportPath), {
    200: outcome(
      { rows: [reportHeader, reportRow], nextCursor: null },
      "Read the report after one PG payout. The first row holds the column labels.",
    ),
    404: reportMissing,
    422: [
      reportSearchInvalid,
      error(
        422,
        "PG_REPORT_CURSOR_INVALID",
        "Invalid report cursor",
        "Send a cursor that is not a row ID from this report.",
      ),
    ],
  }),
  exportPgReport: entry(readQuery(reportQuery, reportPath), {
    200: outcome(
      {
        csv:
          "﻿" +
          [reportHeader, reportRow]
            .map((row) => row.map((cell) => `"${cell}"`).join(","))
            .join("\r\n"),
      },
      "Export the same report as CSV with a byte-order mark and CRLF line ends.",
    ),
    404: reportMissing,
    422: [
      reportSearchInvalid,
      error(
        422,
        "PG_REPORT_EXPORT_LIMIT",
        "Use a shorter report date range",
        "Export more than 10,000 rows.",
      ),
    ],
  }),

  // Draft 37: PG wallet transfers.
  getPgTransferConfig: entry(readPath(agentPath), {
    200: outcome(
      {
        imps: {
          minAmount: 10000,
          maxAmount: 500000,
          dailyLimit: 2500000,
          pennyDropFee: 200,
          feeBasisPoints: 100,
          gstBasisPoints: 1800,
        },
        intra: { minAmount: 1, maxAmount: 999999999, fixedBasisPoints: 20 },
        inter: { minAmount: 100, maxAmount: 999999900, step: 100 },
        topUp: { minAmount: 20000, maxAmount: 500000, step: 10000, sessionValiditySeconds: 180 },
      },
      "Read the limits, steps and rates.",
    ),
    422: badAgent,
    ...unused(404, 409, 429),
  }),
  lookupPgImpsSender: entry(bodyRequest(impsSender, agentPath), {
    200: [
      outcome(impsFound, "Look up a sender this agent registered or unlocked.", "Found"),
      outcome(
        { status: "otp_required" },
        "Look up a sender another agent registered. A view OTP unlocks it.",
        "OTP required",
      ),
      outcome(
        { status: "registration_required" },
        "Look up an unregistered mobile.",
        "Registration required",
      ),
    ],
    422: invalid("Send an unknown service."),
    ...unused(404, 409, 429),
  }),
  lookupPgImpsPincode: entry(bodyRequest({ pincode: "110001" }, agentPath), {
    200: outcome(
      {
        pincode: "110001",
        state: "Delhi",
        district: "Fictional Central",
        tehsils: ["Example Centre"],
      },
      "Use a postal code in the simulated directory.",
    ),
    422: error(
      422,
      "PG_PINCODE_NOT_FOUND",
      "Postal code not found",
      "Use a well-formed postal code outside the directory.",
    ),
    ...unused(404, 409, 429),
  }),
  registerPgImpsSender: entry(
    bodyRequest({ ...impsSender, ...impsProfile, idNumber: aadhaar }, agentPath),
    {
      200: outcome(
        { ...impsFound, beneficiaries: [] },
        "Register a new sender aged 18 to 120. Registering again returns the sender.",
      ),
      422: error(
        422,
        "PG_IMPS_AGE",
        "Sender must be 18 to 120",
        "Send a date of birth less than 18 years ago.",
      ),
      ...unused(404, 409, 429),
    },
    "Core keeps only the last four characters of `idNumber`.",
  ),
  sendPgImpsOtp: entry(
    bodyRequest({ ...impsSender, purpose: "view" }, agentPath),
    {
      200: outcome(pgOtpChallenge, "Send a view OTP for a registered sender."),
      404: [
        error(404, "SENDER_NOT_FOUND", "Sender not found", "Use an unregistered mobile."),
        impsBeneficiaryMissing,
      ],
      422: [impsChargesChanged, impsAmount, pgTransferLow],
      429: [
        error(
          429,
          "PG_OTP_LIMIT",
          "OTP send limit reached",
          "Send three OTPs for the same purpose within ten minutes, then ask for a fourth.",
        ),
        error(
          429,
          "PG_OTP_COOLDOWN",
          "Wait before asking for another OTP",
          "Ask for a second OTP within 30 seconds.",
        ),
      ],
      ...unused(409),
    },
    "A transfer OTP binds the beneficiary, amount, nickname, charges and OTP type. The customer OTP is `123456` and the merchant OTP is `654321`.",
    [
      {
        title: "Transfer OTP",
        request: bodyRequest(
          {
            ...impsQuoteInput,
            nickname: "Ravi savings",
            expectedCharges: 1180,
            isMerchantOtp: false,
            purpose: "transfer",
          },
          agentPath,
        ),
        status: 200,
        body: pgOtpChallenge,
        scenario: impsReady.replace(
          ", then send and verify a transfer OTP for the same details",
          "",
        ),
      },
    ],
  ),
  verifyPgImpsOtp: entry(bodyRequest({ ...impsSender, otpRef, otp: "123456" }, agentPath), {
    200: outcome({ otpRef, purpose: "view" }, "Verify a view OTP with `123456`."),
    409: error(
      409,
      "PG_OTP_EXPIRED",
      "Request a new OTP",
      "Use an unknown, replaced or expired `otpRef`.",
    ),
    422: error(422, "OTP_INVALID", "Invalid OTP", "Send a wrong OTP."),
    429: error(
      429,
      "PG_OTP_LIMIT",
      "OTP attempt limit reached",
      "Submit three wrong OTPs, then try again.",
    ),
    ...unused(404),
  }),
  listPgImpsBanks: entry(readPath(agentPath), {
    200: outcome(
      {
        items: [
          { bankName, ifsc: "FICT0000001" },
          { bankName, ifsc: "FICT0000002" },
          { bankName: "Sample Co-operative Bank", ifsc: "SAMP0000001" },
          { bankName: "Demo Bank of India", ifsc: "DEMO0000001" },
        ],
      },
      "Read the bank directory.",
    ),
    422: badAgent,
    ...unused(404, 409, 429),
  }),
  quotePgImpsPennyDrop: entry(bodyRequest(impsSender, agentPath), {
    200: outcome({ fee: 200, gst: 36, totalCharges: 236 }, "Quote for a registered sender."),
    404: impsSenderMissing,
    422: invalid("Send an unknown service."),
    ...unused(409, 429),
  }),
  verifyPgImpsBeneficiary: entry(transferCreate(impsPennyInput), {
    200: outcome(impsVerified, "Replay the same clientRef and body."),
    201: outcome(
      impsVerified,
      pgFunded + " Verify an account that does not end 00. The charges are debited.",
    ),
    404: impsSenderMissing,
    409: [
      error(
        409,
        "BENEFICIARY_EXISTS",
        "Beneficiary already active",
        "Verify an account already active for this sender.",
      ),
      transferConflict,
    ],
    422: [
      impsChargesChanged,
      error(
        422,
        "BANK_IFSC_MISMATCH",
        "Bank and IFSC do not match",
        "Send a bank name that does not own the IFSC.",
      ),
      error(
        422,
        "PG_PENNY_DROP_FAILED",
        "Bank verification failed",
        "Use an account number ending 00.",
      ),
      pgTransferLow,
    ],
    503: unavailable,
    ...unused(429),
  }),
  confirmPgImpsBeneficiary: entry(
    bodyRequest({ ...impsSender, verificationId: impsVerificationId }, agentPath),
    {
      200: outcome(
        impsBeneficiary,
        "Confirm a live verification. Confirming it again returns the saved beneficiary.",
      ),
      409: [
        error(
          409,
          "PG_VERIFICATION_EXPIRED",
          "Verification expired",
          "Use an unknown verification, or one more than five minutes old.",
        ),
        error(
          409,
          "BENEFICIARY_EXISTS",
          "Beneficiary already active",
          "Confirm an account that became active through another verification.",
        ),
      ],
      422: invalid("Send a non-UUID verification ID."),
      ...unused(404, 429),
    },
  ),
  deactivatePgImpsBeneficiary: entry(
    request({ path: agentPath, body: { ...impsSender, beneficiaryId } }),
    {
      200: outcome({ ...impsBeneficiary, status: "inactive" }, "Deactivate a saved beneficiary."),
      404: impsBeneficiaryMissing,
      422: invalid("Send a non-UUID beneficiary ID."),
      ...unused(409, 429),
    },
  ),
  quotePgImpsTransfer: entry(bodyRequest(impsQuoteInput, agentPath), {
    200: outcome(
      impsQuote,
      pgFunded + " Quote to an active beneficiary. The fee is 1% plus 18% GST.",
    ),
    404: impsBeneficiaryMissing,
    422: [impsAmount, pgTransferLow],
    ...unused(409, 429),
  }),
  createPgImpsTransfer: entry(transferCreate(impsTransferInput), {
    200: outcome(impsTransfer, "Replay the same clientRef and body."),
    201: [
      outcome(impsTransfer, impsReady, "Success"),
      outcome(
        { ...impsTransfer, status: "failed", reason: "PARTNER_DECLINED" },
        impsReady + " Use a beneficiary account ending 01. Nothing is debited.",
        "Declined",
      ),
    ],
    404: impsBeneficiaryMissing,
    409: [
      error(409, "PG_OTP_EXPIRED", "Request a new OTP", "Use an unknown or expired `otpRef`."),
      transferConflict,
    ],
    422: [
      error(
        422,
        "PG_OTP_REQUIRED",
        "Verify an OTP for these transfer details",
        "Use a view OTP, an unverified OTP, or change any bound field.",
      ),
      impsChargesChanged,
      impsAmount,
      pgTransferLow,
    ],
    429: error(
      429,
      "PG_OTP_LIMIT",
      "OTP attempt limit reached",
      "Use an OTP challenge with three failed attempts.",
    ),
    503: unavailable,
  }),
  listPgImpsTransfers: entry(readQuery({ service: "SENDER_TRANSFER" }, agentPath), {
    200: outcome({ items: [impsTransfer] }, "List the last five successful transfers."),
    422: invalid("Send an unknown service."),
    ...unused(404, 409, 429),
  }),
  getPgImpsTransfer: entry(readPath({ agentId, id: impsTransferId }), {
    200: outcome(impsTransfer, "Read the receipt of a transfer."),
    404: error(
      404,
      "TRANSACTION_NOT_FOUND",
      "PG IMPS receipt unavailable",
      "Use an unknown ID or another agent's.",
    ),
    422: invalid("Use a non-UUID transfer ID."),
    ...unused(409, 429),
  }),
  lookupPgIntraRecipient: entry(bodyRequest({ mobile: "9000000010" }, agentPath), {
    200: outcome(intraParty, "Use the mobile of an active sub-agent or approved agent."),
    422: [recipientInvalid, selfTransfer],
    ...unused(404, 409, 429),
  }),
  quotePgIntraTransfer: entry(bodyRequest(intraInput, agentPath), {
    200: outcome(
      intraQuote,
      pgFunded + " The fixed 0.2% and the agent's custom charge come off the amount.",
    ),
    422: [
      selfTransfer,
      recipientInvalid,
      error(
        422,
        "PG_CUSTOM_CHARGE_INVALID",
        "Fees leave no transfer amount",
        "Send a custom charge that, with the fixed charge, uses the whole amount.",
      ),
      pgTransferLow,
    ],
    ...unused(404, 409, 429),
  }),
  createPgIntraTransfer: entry(
    transferCreate({ ...intraInput, expectedFinalAmount: 99300, clientRef }),
    {
      200: outcome(intraTransfer, "Replay the same clientRef and body."),
      201: outcome(
        intraTransfer,
        pgFunded + " Submit the quoted final amount. The recipient's PG wallet is credited.",
      ),
      409: transferConflict,
      422: [
        error(
          422,
          "QUOTE_INVALID",
          "Review the current net amount",
          "Send `expectedFinalAmount` that differs from the quote.",
        ),
        selfTransfer,
        pgTransferLow,
      ],
      503: unavailable,
      ...unused(404, 429),
    },
  ),
  listPgInterAgents: entry(readPath(agentPath), {
    200: outcome(
      { items: [interAgent] },
      "List the agent's manager and active sub-agents with PG balances.",
    ),
    422: badAgent,
    ...unused(404, 409, 429),
  }),
  searchPgInterAgent: entry(bodyRequest({ mobile: "9000000010" }, agentPath), {
    200: outcome(interAgent, "Search the mobile of a mapped agent."),
    422: error(
      422,
      "PG_RECIPIENT_INVALID",
      "Mapped agent unavailable",
      "Search a mobile outside the agent's manager and sub-agents.",
    ),
    ...unused(404, 409, 429),
  }),
  createPgInterTransfer: entry(
    transferCreate({ counterpartyId: otherId, amount: 50000, mode: "push", clientRef }),
    {
      200: outcome(interPush, "Replay the same clientRef and body."),
      201: outcome(interPush, pgFunded + " Push funds to a mapped agent."),
      409: transferConflict,
      422: [
        error(
          422,
          "PG_RECIPIENT_INVALID",
          "Mapped agent unavailable for this transfer",
          "Use an unmapped agent, or `pull_any` from the agent's manager.",
        ),
        error(
          422,
          "PG_ORIGINAL_TRANSFER_INVALID",
          "Original push unavailable",
          "Pull against an unknown push or another counterparty's push.",
        ),
        error(
          422,
          "AMOUNT_OUT_OF_RANGE",
          "Amount exceeds the remaining push principal",
          "Pull more than remains of the original push.",
        ),
        pgTransferLow,
      ],
      503: unavailable,
      ...unused(404, 429),
    },
    "`push` debits this agent. `pull` takes back part of an earlier push and needs `originalTransferId`. `pull_any` takes funds from a sub-agent.",
    [
      {
        title: "Pull back part of a push",
        request: transferCreate({
          counterpartyId: otherId,
          amount: 20000,
          mode: "pull",
          originalTransferId: interPushId,
          clientRef: creditEditRef,
        }),
        status: 201,
        body: {
          ...interPush,
          id: "2d8f5b1e-7a3c-4e69-8b04-f6c1a9e3d752",
          amount: 20000,
          mode: "pull",
          originalTransferId: interPushId,
          remaining: 30000,
        },
        scenario:
          "Pull from the counterparty of an earlier push. `remaining` is what can still be pulled.",
      },
    ],
  ),
  createPgTopUp: entry(transferCreate(topUpInput), {
    200: outcome(topUp, "Replay the same clientRef and body. The replay shows the current state."),
    201: outcome(
      topUp,
      "Create a session in ₹100 steps between ₹200 and ₹5,000. Open `redirectUrl` to pay.",
    ),
    409: transferConflict,
    422: error(
      422,
      "AMOUNT_OUT_OF_RANGE",
      "Amount outside the configured PG limits",
      "Send an amount off the ₹100 step or outside the limits.",
    ),
    503: unavailable,
    ...unused(404, 429),
  }),
  getPgTopUp: entry(readPath({ agentId, id: topUpId }), {
    200: [
      outcome(topUp, "Poll before the customer pays.", "Pending"),
      outcome(
        { ...topUp, status: "success", redirectUrl: null, completedAt: later },
        "Confirm the hosted page. The PG wallet is credited.",
        "Success",
      ),
      outcome(
        { ...topUp, status: "expired", redirectUrl: null, completedAt: "2026-11-21T09:03:00.000Z" },
        "Poll after the session expires unpaid.",
        "Expired",
      ),
    ],
    404: error(
      404,
      "PG_PAYMENT_NOT_FOUND",
      "Top-up unavailable",
      "Use an unknown session ID or another agent's.",
    ),
    422: invalid("Use a non-UUID session ID."),
    ...unused(409, 429),
  }),
};

const simulatorProblem = (status, code, reason, detail, scenario) =>
  outcome(
    {
      type: "about:blank",
      title: {
        403: "Forbidden",
        404: "Not Found",
        409: "Conflict",
        422: "Unprocessable Content",
        429: "Too Many Requests",
      }[status],
      status,
      code,
      reason,
      detail,
      requestId,
    },
    scenario,
  );
const schemaProblem = (scenario) =>
  simulatorProblem(
    422,
    "VALIDATION_ERROR",
    "SCHEMA_VALIDATION",
    "Check the information you submitted and try again.",
    scenario,
  );
const invalidAgentPath = schemaProblem("Use a non-UUID agent ID.");
const keyedWrite = (body, path = agentPath) =>
  request({ path, body, headers: { "Idempotency-Key": body.clientRef } });
const businessPath = { agentId, option: "business_details" };
const businessStep = {
  kind: "form",
  stepId: "step-0",
  fieldSchemaVersion: 1,
  fields: [
    {
      key: "businessName",
      type: "text",
      label: { key: "registration.business_name", en: "Business name" },
      required: true,
      rules: [
        {
          type: "pattern",
          pattern: "^[A-Za-z][A-Za-z0-9 .&-]{1,79}$",
          message: { key: "registration.field.business_name", en: "Enter a valid business name." },
        },
      ],
    },
    {
      key: "businessType",
      type: "select",
      label: { key: "registration.business_type", en: "Business type" },
      required: true,
      options: [
        { value: "retail", label: { key: "registration.retail", en: "Retail" } },
        { value: "services", label: { key: "registration.services", en: "Services" } },
      ],
    },
    {
      key: "homeBased",
      type: "toggle",
      label: { key: "registration.home_based", en: "Home-based business" },
    },
  ],
  hi: {
    "registration.business_name": "व्यवसाय का नाम",
    "registration.business_type": "व्यवसाय का प्रकार",
    "registration.retail": "खुदरा",
    "registration.services": "सेवाएँ",
    "registration.home_based": "घर से संचालित व्यवसाय",
    "registration.field.business_name": "व्यवसाय का सही नाम दर्ज करें।",
  },
};
const registrationMissing = simulatorProblem(
  404,
  "REGISTRATION_NOT_FOUND",
  "SIM_REGISTRATION_OPTION_MISSING",
  "Registration option unavailable.",
  "Request an unknown option.",
);
const reversalResult = {
  ...netTransfer,
  kind: "reversal",
  direction: "received",
  amount: 30000,
  total: 30000,
  remarks: null,
};
const reversalConsent = { accepted: true, termsVersion: "reversal-1", managerId: agentId };
const pickupEmployee = {
  code: "1234567",
  name: "Simulated employee",
  branch: "Mumbai Central",
  hub: "Mumbai",
  state: "Maharashtra",
  maskedMobile: "******4321",
};
const pickupInput = { employeeCode: pickupEmployee.code, rupees: 1000 };
const pickupQuote = { ...pickupInput, amount: 100000, fee: 0, total: 100000 };
const pickupChallenge = {
  challengeId: otpRef,
  attemptsLeft: 3,
  resendsLeft: 2,
  resendAt: "2026-11-21T09:00:30.000Z",
  expiresAt: expiry,
};
const pickup = {
  id: clientRef,
  kind: "cash_pickup",
  billerId: "cash_pickup",
  billerName: "Cash pickup",
  reference: pickupEmployee.code,
  amount: pickupQuote.amount,
  fee: 0,
  total: pickupQuote.total,
  status: "pending",
  reason: null,
  providerRef: null,
  createdAt: now,
  completedAt: null,
  challenge: pickupChallenge,
};
const pickupPath = { agentId, id: clientRef };
const employeeMissing = simulatorProblem(
  404,
  "CMS_EMPLOYEE_INACTIVE",
  "SIM_CMS_EMPLOYEE_INACTIVE",
  "This employee is inactive.",
  "Use employee code 1234568.",
);
const pickupMissing = simulatorProblem(
  404,
  "CMS_PAYMENT_NOT_FOUND",
  "SIM_CMS_DEPOSITION_ID_UNKNOWN",
  "We couldn't find that collection payment.",
  "Use an unknown pickup UUID.",
);
const reasonPath = { code: "CUSTOM_GLARE_ON_ID" };
const reasonCreate = {
  ...reasonPath,
  labelEn: "Flash glare on ID",
  labelHi: "आईडी पर चमक है",
  scope: "document",
};
const reasonEdit = { labelEn: "Strong glare on ID", labelHi: "आईडी पर तेज़ चमक" };
const editedReason = { ...reasonCreate, ...reasonEdit, label: reasonEdit.labelEn };
const reasonErrors = (edit = false) => ({
  404: simulatorProblem(
    404,
    "KYC_REASON_NOT_FOUND",
    edit ? "SIM_KYC_REASON_UPDATE_TARGET_UNKNOWN" : "SIM_KYC_REASON_STATUS_TARGET_UNKNOWN",
    "We couldn't find that rejection reason.",
    "Use an unknown reason code.",
  ),
  409: simulatorProblem(
    409,
    "KYC_REASON_VERSION_MISMATCH",
    edit ? "SIM_KYC_REASON_UPDATE_VERSION_CHANGED" : "SIM_KYC_REASON_STATUS_VERSION_CHANGED",
    "Refresh and try updating the rejection reason again.",
    "Send a stale expectedVersion.",
  ),
  422: schemaProblem("Omit expectedVersion."),
  503: unavailable,
});
const dispatchRecipient = { id: otherId, name: netMember.name };
const dispatchOrder = { bookingId, recipientId: otherId, quantity: 1 };
const dispatchSummary = {
  ...dispatchOrder,
  id: clientRef,
  recipientName: dispatchRecipient.name,
  status: "recorded",
  device: rdScan.name,
  createdAt: now,
};
const dispatchReceipt = { ...dispatchSummary, shippingDetails: "Fixture office" };
const dispatchForbidden = simulatorProblem(
  403,
  "DEVICE_DISPATCH_FORBIDDEN",
  "SIM_DEVICE_DISPATCH_MANAGER_REQUIRED",
  "Only distributors can dispatch devices.",
  "Use an agent without a distributor record.",
);
const recipientMissing = simulatorProblem(
  404,
  "DEVICE_DISPATCH_RECIPIENT_NOT_FOUND",
  "SIM_DEVICE_DISPATCH_ACTIVE_RECIPIENT_MISSING",
  "No active sub-agent was found for these details.",
  "Use an inactive sub-agent.",
);
const currentExamples = {
  listRegistrations: entry(readPath(agentPath), {
    200: outcome(
      {
        items: ["business_details", "example_bank"].map((option) => ({
          option,
          titleCode: "REGISTRATION_" + option.toUpperCase(),
          status: "not_started",
          retryAllowed: false,
          currentStepId: "step-0",
        })),
      },
      "Read both seeded options before starting either flow with a non-mandatory agent.",
    ),
    404: declared,
    422: invalidAgentPath,
  }),
  getRegistrationStep: entry(readPath(businessPath), {
    200: outcome(businessStep, "Read the initial business form."),
    404: registrationMissing,
    422: invalidAgentPath,
  }),
  submitRegistrationStep: entry(
    keyedWrite(
      {
        clientRef,
        stepId: "step-0",
        payload: { businessName: "Sample shop", businessType: "retail", homeBased: false },
      },
      businessPath,
    ),
    {
      200: outcome(
        { stepId: "step-1", kind: "done", status: "pending_review" },
        "Submit the initial business form.",
      ),
      404: registrationMissing,
      409: simulatorProblem(
        409,
        "REGISTRATION_STEP_STALE",
        "SIM_REGISTRATION_REVISION_CHANGED",
        "This step changed. Reopen the registration to continue.",
        "Submit the old step again with a fresh key.",
      ),
      422: invalidAgentPath,
      503: unavailable,
    },
  ),
  createNetworkReversal: entry(keyedWrite({ clientRef, quoteId: quoteRef, expectedTotal: 30000 }), {
    200: outcome(reversalResult, "Replay the same key and request."),
    201: outcome(
      reversalResult,
      "Quote a reversal for a funded direct member with current reversal consent.",
    ),
    403: simulatorProblem(
      403,
      "NETWORK_NOT_SENDER",
      "SIM_NETWORK_SENDER_MANAGER_RECORD_MISSING",
      "Your account can't send network transfers.",
      "Use an agent without a manager record.",
    ),
    404: simulatorProblem(
      404,
      "NETWORK_NOT_DIRECT_MEMBER",
      "SIM_NETWORK_REVERSAL_MEMBER_OUTSIDE_SCOPE",
      "Select a member of your direct network.",
      "Move the member outside the distributor's network after quoting.",
    ),
    409: simulatorProblem(
      409,
      "NETWORK_REVERSAL_NOT_CONSENTED",
      "SIM_NETWORK_REVERSAL_CONSENT_MISSING",
      "This member has not accepted reversal consent.",
      "Withdraw reversal consent after quoting.",
    ),
    422: simulatorProblem(
      422,
      "QUOTE_INVALID",
      "SIM_NETWORK_SUBMISSION_QUOTE_MISMATCH_OR_USED",
      "Get a new quote and check the amount and fees before continuing.",
      "Use an unknown quote ID.",
    ),
    503: unavailable,
  }),
  setNetworkReversalConsent: entry(bodyRequest(reversalConsent, { agentId: otherId }), {
    200: outcome(
      { ...netConsent, reversal: { ...netConsent.reversal, accepted: true, updatedAt: now } },
      "Accept reversal terms as a member with credit consent.",
    ),
    409: simulatorProblem(
      409,
      "NETWORK_CONSENT_CHANGED",
      "SIM_NETWORK_CONSENT_TERMS_MISMATCH",
      "Review the updated network consent terms.",
      "Use the credit consent version.",
    ),
    422: invalidAgentPath,
  }),
  lookupCmsEmployee: entry(readPath({ agentId, code: pickupEmployee.code }), {
    200: outcome(pickupEmployee, "Look up the active fixture employee."),
    404: employeeMissing,
    422: invalidAgentPath,
  }),
  quoteCmsDeposition: entry(bodyRequest(pickupInput, agentPath), {
    200: outcome(
      pickupQuote,
      "Use the default zero fee. The input rupees field counts whole rupees. Amount, fee and total are paise.",
    ),
    404: employeeMissing,
    422: invalidAgentPath,
  }),
  initiateCmsDeposition: entry(
    keyedWrite({ ...pickupInput, clientRef, expectedTotal: pickupQuote.total }),
    {
      200: outcome(pickup, "Replay before answering the challenge."),
      201: outcome(pickup, "Submit the quoted total for the active employee."),
      404: employeeMissing,
      409: simulatorProblem(
        409,
        "IDEMPOTENCY_CONFLICT",
        "SIM_CMS_DEPOSITION_REPLAY_MISMATCH",
        "The details of this request have changed. Check the status of the earlier request before trying again.",
        "Change the amount on replay.",
      ),
      422: simulatorProblem(
        422,
        "QUOTE_INVALID",
        "SIM_CMS_DEPOSITION_QUOTE_CHANGED",
        "Get a new quote and check the amount and fees before continuing.",
        "Change expectedTotal on a fresh request.",
      ),
      503: unavailable,
    },
  ),
  getCmsDeposition: entry(readPath(pickupPath), {
    200: outcome(pickup, "Read before verification."),
    404: pickupMissing,
  }),
  verifyCmsDeposition: entry(
    bodyRequest({ challengeId: otpRef, attemptsLeft: 3, otp: "123456" }, pickupPath),
    {
      200: outcome(
        {
          ...pickup,
          status: "success",
          challenge: null,
          completedAt: later,
          providerRef: "CMS-" + clientRef,
        },
        "Fund the agent wallet and answer the first fixture challenge before expiry.",
      ),
      404: pickupMissing,
      422: invalidAgentPath,
    },
  ),
  resendCmsDepositionOtp: entry(bodyRequest({ challengeId: otpRef }, pickupPath), {
    200: outcome(
      {
        ...pickup,
        challenge: {
          ...pickupChallenge,
          challengeId: otherId,
          resendsLeft: 1,
          resendAt: "2026-11-21T09:01:00.000Z",
          expiresAt: "2026-11-21T09:05:30.000Z",
        },
      },
      "Instead of verifying, resend 30 seconds after initiation.",
    ),
    404: pickupMissing,
    429: simulatorProblem(
      429,
      "CMS_DEPOSITION_RESEND_EARLY",
      "SIM_CMS_DEPOSITION_OTP_RESEND_TOO_EARLY",
      "Wait before requesting another employee OTP.",
      "Resend before resendAt.",
    ),
  }),
  listPgBillers: entry(readPath(agentPath), {
    200: outcome(
      {
        items: [
          { id: "cedar-card", name: "Cedar Card" },
          { id: "maple-card", name: "Maple Card" },
        ],
      },
      "Read the simulator card billers.",
    ),
    422: invalidAgentPath,
  }),
  fetchPgBill: entry(
    bodyRequest({ billerId: "cedar-card", customerMobile: mobile, last4: "1234" }, agentPath),
    {
      200: outcome(
        { fetchRef, expiresAt: expiry },
        "Fetch a Cedar Card bill with ordinary fixture digits.",
      ),
      404: simulatorProblem(
        404,
        "BILL_NOT_FOUND",
        "SIM_PG_BILL_FETCH_NOT_FOUND",
        "We couldn't find a bill. Check the bill details and try again.",
        "Use last4 0000.",
      ),
      422: simulatorProblem(
        422,
        "PG_BILLER_NOT_FOUND",
        "SIM_PG_BILLER_NOT_FOUND",
        "Choose a valid credit card biller.",
        "Use an unknown biller ID.",
      ),
    },
  ),
  createKycReviewReason: entry(createRequest({ ...reasonCreate, actorRef: "admin_1", clientRef }), {
    200: outcome(
      { ...reasonCreate, label: reasonCreate.labelEn, status: "active", version: 1 },
      "Create a new document reason.",
    ),
    409: simulatorProblem(
      409,
      "KYC_REASON_CODE_EXISTS",
      "SIM_KYC_REASON_CREATE_CODE_EXISTS",
      "A rejection reason with this code already exists.",
      "Repeat the code with a new key.",
    ),
    422: schemaProblem("Omit labelEn."),
    503: unavailable,
  }),
  updateKycReviewReason: entry(
    keyedWrite(
      { ...reasonEdit, actorRef: "admin_1", clientRef: otherId, expectedVersion: 1 },
      reasonPath,
    ),
    {
      200: outcome(
        { ...editedReason, status: "active", version: 2 },
        "Edit the labels of the new reason.",
      ),
      ...reasonErrors(true),
    },
  ),
  retireKycReviewReason: entry(
    keyedWrite({ actorRef: "admin_1", clientRef: txId, expectedVersion: 2 }, reasonPath),
    {
      200: outcome({ ...editedReason, status: "retired", version: 3 }, "Retire the edited reason."),
      ...reasonErrors(),
    },
  ),
  restoreKycReviewReason: entry(
    keyedWrite({ actorRef: "admin_1", clientRef: quoteRef, expectedVersion: 3 }, reasonPath),
    {
      200: outcome(
        { ...editedReason, status: "active", version: 4 },
        "Restore the retired reason.",
      ),
      ...reasonErrors(),
    },
  ),
  listDeviceSubscriptions: entry(readQuery({ limit: 25 }, agentPath), {
    200: outcome(
      {
        items: [
          {
            id: "10000000-0000-4000-8000-000000000001",
            device: "Pocket mATM",
            serial: "SIM-MATM-01",
            plan: "mATM service",
            startsOn: "2026-01-01",
            endsOn: "2026-12-31",
            renewsOn: "2027-01-01",
            status: "active",
          },
          {
            id: "10000000-0000-4000-8000-000000000002",
            device: rdScan.name,
            serial: null,
            plan: "RD service",
            startsOn: "2025-01-01",
            endsOn: "2025-12-31",
            renewsOn: null,
            status: "expired",
          },
        ],
        nextCursor: null,
      },
      "Seed the simulator subscription fixtures.",
    ),
    422: invalidAgentPath,
  }),
  lookupDispatchRecipient: entry(bodyRequest({ mobile: netMember.mobile }, agentPath), {
    200: outcome(dispatchRecipient, "Look up an active direct sub-agent."),
    403: dispatchForbidden,
    404: recipientMissing,
    422: invalidAgentPath,
  }),
  dispatchDevices: entry(
    keyedWrite({ ...dispatchOrder, clientRef, shippingDetails: dispatchReceipt.shippingDetails }),
    {
      200: outcome(dispatchReceipt, "Replay the same dispatch."),
      201: outcome(dispatchReceipt, "Allocate one purchased scanner to an active sub-agent."),
      403: dispatchForbidden,
      404: recipientMissing,
      409: simulatorProblem(
        409,
        "DEVICE_DISPATCH_QUANTITY_UNAVAILABLE",
        "SIM_DEVICE_DISPATCH_STOCK_EXCEEDED",
        "The order has fewer devices available. Check the remaining quantity.",
        "Allocate the last scanner again with a fresh key.",
      ),
      422: invalidAgentPath,
      503: unavailable,
    },
  ),
  listDeviceDispatches: entry(readQuery({ limit: 25 }, agentPath), {
    200: outcome(
      { items: [dispatchSummary], nextCursor: null },
      "List the distributor's single recorded dispatch.",
    ),
    403: dispatchForbidden,
    422: invalidAgentPath,
  }),
  getDeviceDispatch: entry(readPath({ agentId, id: clientRef }), {
    200: outcome(dispatchReceipt, "Read the receipt by client reference."),
    403: dispatchForbidden,
    404: simulatorProblem(
      404,
      "DEVICE_DISPATCH_NOT_FOUND",
      "SIM_DEVICE_DISPATCH_RECEIPT_MISSING",
      "Dispatch receipt not found.",
      "Use an unknown dispatch UUID.",
    ),
    422: invalidAgentPath,
  }),
};

export const examples = {
  ...currentExamples,
  ...onboardingExamples,
  ...laterExamples,
  listNetworkMembers: entry(bodyRequest({ search: "Asha", limit: 25 }, agentPath), {
    200: outcome(
      { items: [{ ...netMember, balance: 45000, reversible: false }], nextCursor: null },
      "Seed a distributor and a member with 45,000 paise available and credit consent only.",
    ),
    403: notSender,
    422: invalid("Send a malformed cursor."),
  }),
  lookupNetworkRecipient: entry(bodyRequest({ identifier: "9000000070" }, agentPath), {
    200: outcome(
      {
        ...netMember,
        id: quoteRef,
        name: "Gita Otherline",
        mobile: "9000000070",
        consented: false,
      },
      "Look up an agent in another distributor's network. Consent is never disclosed.",
    ),
    403: notSender,
    404: netNotFound,
    422: invalid("Send an identifier that is neither a UUID nor a ten-digit mobile."),
  }),
  quoteNetworkTransfer: entry(bodyRequest(netQuoteInput, agentPath), {
    200: [
      outcome(netQuote, "Quote a credit to a consented member."),
      outcome(
        { ...netQuote, kind: "inter_network", fee: 200, total: 25200 },
        "Quote a transfer to an agent in another network. The simulator charges a ₹2 fee.",
        "Inter-network",
      ),
    ],
    403: notSender,
    404: netNotFound,
    409: [netInactive, netNotConsented],
    422: [netLimit, invalid("Send a non-integer amount.")],
  }),
  createNetworkTransfer: entry(
    request({
      path: agentPath,
      body: { quoteId: quoteRef, expectedTotal: 25000, remarks: "Float top-up", clientRef },
      headers: { "Idempotency-Key": clientRef },
    }),
    {
      200: outcome(netTransfer, "Replay the same sender, clientRef and body."),
      201: [
        outcome(
          netTransfer,
          "Fund the wallet and use a recipient mobile that does not end 01 or 02.",
          "Success",
        ),
        outcome(
          { ...netTransfer, status: "pending", completedAt: null },
          "Use a recipient mobile ending 02, or an amount of ₹99.02.",
          "Pending",
        ),
        outcome(
          { ...netTransfer, status: "failed", reason: "PARTNER_DECLINED" },
          "Use a recipient mobile ending 01, or an amount of ₹99.01.",
          "Declined",
        ),
        outcome(
          { ...netTransfer, status: "failed", reason: "INSUFFICIENT_BALANCE" },
          "Use an available balance smaller than the total.",
          "Insufficient balance",
        ),
      ],
      403: notSender,
      404: netNotFound,
      409: [
        netInactive,
        netNotConsented,
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Transfer details changed",
          "Reuse the same clientRef with another quote, total or remarks.",
        ),
      ],
      422: [netQuoteInvalid, netLimit],
      503: unavailable,
    },
    "Use a live quote. If the outcome is unknown, retry the original payload and key. Success debits the sender (amount plus fee) and credits the receiver (amount) in the same ledger transaction.",
  ),
  listNetworkTransfers: entry(
    readQuery(
      { from: "2026-11-21", to: "2026-11-21", kind: "credit", direction: "sent" },
      agentPath,
    ),
    {
      200: outcome(
        { items: [netTransfer], nextCursor: null },
        "Use the IST creation date. Receivers see only successful transfers.",
      ),
      422: invalid("Select dates more than 31 days apart."),
    },
  ),
  getNetworkTransfer: entry(readPath({ ...agentPath, id: txId }), {
    200: outcome(netTransfer, "Read the transfer as sender or receiver, or poll a pending one."),
    404: error(
      404,
      "NETWORK_TRANSFER_NOT_FOUND",
      "Transfer not found",
      "Read an unknown transfer, or a transfer of another agent.",
    ),
    422: invalid("Use a non-UUID transfer ID."),
  }),
  getNetworkConsent: entry(readPath(agentPath), {
    200: outcome(netConsent, "Read the consent of a sub-agent for its current manager."),
    422: invalid("Use an invalid agent UUID."),
  }),
  setNetworkConsent: entry(
    bodyRequest({ accepted: true, termsVersion: "1", managerId: agentId }, agentPath),
    {
      200: outcome(
        netConsent,
        "Accept or withdraw consent. Repeating the same value changes nothing.",
      ),
      409: error(
        409,
        "NETWORK_CONSENT_CHANGED",
        "Review the current network consent terms",
        "Send a managerId that is not the agent's current manager, or an outdated termsVersion.",
      ),
      422: invalid("Omit a required field."),
    },
  ),
  listCmsBillers: entry(readPath(agentPath), {
    200: outcome(
      { items: [{ id: "loan", name: "Example Finance", fields: cmsFields }] },
      "Read the published biller catalogue.",
    ),
    422: invalid("Use an invalid agent UUID."),
  }),
  fetchCmsReference: entry(bodyRequest(cmsLookup, agentPath), {
    200: outcome(cmsReference, "Use a fictional loan reference and registered mobile."),
    404: [
      error(404, "CMS_BILLER_NOT_FOUND", "Biller not found", "Use an unknown biller ID."),
      error(
        404,
        "CMS_REFERENCE_NOT_FOUND",
        "Customer reference not found",
        "Use a customer reference ending 03.",
      ),
    ],
    409: [cmsAlreadyPaid, cmsPending],
    422: invalid("Omit a required field or use an unsupported field key."),
  }),
  quoteCmsPayment: entry(bodyRequest(cmsQuoteInput, agentPath), {
    200: outcome(cmsQuote, "Use the fresh fetchRef and the fixed amount due."),
    409: [cmsAlreadyPaid, cmsPending],
    422: [cmsQuoteInvalid, cmsAmountMismatch],
  }),
  payCms: entry(
    request({
      path: agentPath,
      body: { ...cmsQuoteInput, clientRef, expectedTotal: cmsQuote.total },
      headers: { "Idempotency-Key": clientRef },
    }),
    {
      200: outcome(cmsPaid, "Replay the same agent, clientRef and payment body."),
      201: [
        outcome(cmsPaid, "Fund the wallet and use a successful reference.", "Success"),
        outcome(
          {
            ...cmsPaid,
            reference: "LOAN1002",
            status: "pending",
            providerRef: null,
            completedAt: null,
          },
          "Use a reference ending 02 and a funded wallet.",
          "Pending",
        ),
        outcome(
          {
            ...cmsPaid,
            reference: "LOAN1001",
            status: "failed",
            reason: "PARTNER_DECLINED",
            providerRef: null,
          },
          "Use a reference ending 01 and a funded wallet.",
          "Declined",
        ),
        outcome(
          { ...cmsPaid, status: "failed", reason: "INSUFFICIENT_BALANCE", providerRef: null },
          "Use an available balance smaller than the total.",
          "Insufficient balance",
        ),
      ],
      409: [
        cmsAlreadyPaid,
        cmsPending,
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Payment details changed",
          "Reuse the same clientRef with another amount.",
        ),
      ],
      422: [cmsQuoteInvalid, cmsAmountMismatch],
      503: unavailable,
    },
    "Use a live fetchRef. If the outcome is unknown, retry the original payment payload and key.",
  ),
  listCmsPayments: entry(readQuery({ from: "2026-11-21", to: "2026-11-21" }, agentPath), {
    200: outcome(
      { items: [cmsPaid], nextCursor: null },
      "Use the IST creation date of the payment.",
    ),
    422: invalid("Select dates more than 31 days apart."),
  }),
  getCmsPayment: entry(readPath({ ...agentPath, id: txId }), {
    200: outcome(cmsPaid, "Read the payment or poll a pending payment until it settles."),
    404: error(
      404,
      "CMS_PAYMENT_NOT_FOUND",
      "Payment not found",
      "Read an unknown or another agent's payment ID.",
    ),
    422: invalid("Use a non-UUID payment ID."),
  }),
  listInsuranceRenewals: entry(
    bodyRequest({ search: "shop", status: "overdue", limit: 25 }, agentPath),
    {
      200: outcome(
        {
          items: [
            {
              id: otherId,
              policyNumber: "910000002",
              holderName: "Ravi Sharma",
              product: "Shop insurance",
              dueDate: "2026-11-18",
              amount: 260000,
              status: "overdue",
              partner: "insurancedekho",
              vehicleNumber: null,
            },
          ],
          nextCursor: null,
          updatedAt: now,
        },
        "Search the fictional agent renewal report for overdue shop insurance.",
      ),
      422: invalid("Use an unknown status or an invalid cursor."),
    },
  ),
  fetchLicPolicy: entry(bodyRequest(licLookup, agentPath), {
    200: outcome(licPolicy, "Use the example fictional policy details."),
    404: error(
      404,
      "LIC_POLICY_NOT_FOUND",
      "No LIC policy matches these details",
      "Use a policy ending 03.",
    ),
    409: [licAlreadyPaid, licPending],
    422: invalid("Use a policy number containing letters."),
  }),
  quoteLicPremium: entry(bodyRequest({ fetchRef }, agentPath), {
    200: outcome(licQuote, "Use the reference from a fresh LIC policy fetch."),
    409: [licAlreadyPaid, licPending],
    422: licQuoteInvalid,
  }),
  payLicPremium: entry(
    licPayRequest,
    {
      200: outcome(licPaid, "Repeat the same agent, key and body after payment."),
      201: [
        outcome(licPaid, "Fund the wallet and use the fetched example policy.", "Success"),
        outcome(
          {
            ...licPaid,
            policyNumber: "123456702",
            status: "pending",
            providerRef: null,
            completedAt: null,
          },
          "Pay a policy ending 02 with sufficient funds.",
          "Pending",
        ),
        outcome(
          {
            ...licPaid,
            policyNumber: "123456701",
            status: "failed",
            reason: "PARTNER_DECLINED",
            providerRef: null,
          },
          "Pay a policy ending 01 with sufficient funds.",
          "Declined",
        ),
        outcome(
          { ...licPaid, status: "failed", reason: "INSUFFICIENT_BALANCE", providerRef: null },
          "Attempt payment with available balance below the total.",
          "Insufficient balance",
        ),
      ],
      409: [
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Payment details changed",
          "Repeat a submitted payment reference with a changed total.",
        ),
        licAlreadyPaid,
        licPending,
      ],
      422: licQuoteInvalid,
      503: unavailable,
    },
    "Replace the example fetchRef with the live reference from the fetch. Replay the same Idempotency-Key and clientRef if submission outcome is unknown.",
  ),
  listLicPayments: entry(
    readQuery({ from: "2026-11-21", to: "2026-11-21", limit: 25 }, agentPath),
    {
      200: outcome({ items: [licPaid], nextCursor: null }, "Use the IST date of the payment."),
      422: invalid("Use a date range longer than 31 days."),
    },
  ),
  getLicPayment: entry(readPath({ ...agentPath, id: txId }), {
    200: outcome(
      licPaid,
      "Read a successful payment, or poll a pending payment until it succeeds.",
    ),
    404: error(
      404,
      "LIC_PAYMENT_NOT_FOUND",
      "Payment not found",
      "Use an unknown or other agent's payment ID.",
    ),
    422: invalid("Use a non-UUID ID."),
  }),
  getPgConfig: entry(readPath(agentPath), {
    200: outcome(
      {
        minAmount: 100000,
        maxAmount: 20000000,
        sessionValiditySeconds: 180,
        feeSlabs: [
          {
            method: "card",
            cardType: "debit",
            minAmount: 100000,
            maxAmount: 200000,
            basisPoints: 50,
            scheme: "Visa",
          },
          {
            method: "card",
            cardType: "debit",
            minAmount: 200001,
            maxAmount: 20000000,
            basisPoints: 90,
            scheme: "Visa",
          },
          {
            method: "card",
            cardType: "debit",
            minAmount: 100000,
            maxAmount: 20000000,
            basisPoints: 40,
            scheme: "RuPay",
          },
          {
            method: "card",
            cardType: "credit",
            minAmount: 100000,
            maxAmount: 20000000,
            basisPoints: 200,
            scheme: "Mastercard",
          },
          {
            method: "net_banking",
            cardType: null,
            minAmount: 100000,
            maxAmount: 20000000,
            basisPoints: 100,
          },
        ],
        categories: [
          {
            id: "TRAVEL",
            minAmount: 100000,
            maxAmount: 1500000,
            suggestedAmounts: [100000, 200000, 300000, 400000, 500000],
          },
          {
            id: "UTILITY",
            minAmount: 100000,
            maxAmount: 20000000,
            suggestedAmounts: [100000, 200000, 300000, 400000, 500000],
          },
          {
            id: "FASTAG",
            minAmount: 100000,
            maxAmount: 1500000,
            suggestedAmounts: [100000, 200000, 300000, 400000, 500000],
          },
          {
            id: "EDUCATION",
            minAmount: 1000000,
            maxAmount: 10000000,
            suggestedAmounts: [1000000, 2000000, 3000000, 4000000, 5000000],
          },
        ],
        settlement: {
          minAmount: 10000,
          maxAmount: 20000000,
          serviceFeeBasisPoints: 100,
          gstBasisPoints: 1800,
        },
      },
      "Read for any simulator agent.",
    ),
    422: badPgAgentId,
  }),
  lookupPgBin: entry(bodyRequest({ bin: "400000" }, agentPath), {
    200: outcome(pgCard, "Use a simulator BIN starting with 4."),
    422: error(422, "PG_BIN_UNSUPPORTED", "This card is not supported", "Use BIN 100000."),
  }),
  quotePg: entry(bodyRequest(pgQuoteInput, agentPath), {
    200: outcome(pgQuote, "Use the example BIN and amount."),
    422: error(422, "AMOUNT_OUT_OF_RANGE", "Amount outside PG limits", "Quote 100 paise."),
  }),
  createPgSession: entry(
    {
      ...bodyRequest(pgCreate, agentPath),
      headers: { "X-Request-ID": requestId, "Idempotency-Key": clientRef },
    },
    {
      200: outcome(pgSession, "Replay the same request before confirmation."),
      201: outcome(
        pgSession,
        "Create a Settle Later session with a fresh reference. Success credits the net amount to the PG wallet.",
      ),
      404: [pgMissingAccount, pgCustomerMissing],
      409: [
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Payment details changed",
          "Reuse the reference with a different amount.",
        ),
        error(
          409,
          "PG_ACCOUNT_NOT_ACTIVE",
          "Choose an active penny-drop verified account",
          "Settle Now to an inactive account.",
        ),
        pgCustomerState("Settle Now for a customer that has not completed DigiLocker."),
        error(
          409,
          "PG_EMAIL_REQUIRED",
          "Add the customer email first",
          "Settle Now for a customer without an email.",
        ),
        error(
          409,
          "PG_OTP_REQUIRED",
          "Verify an OTP for this payment",
          "Settle Now with an unverified or used payment OTP, or change a bound field.",
        ),
      ],
      422: error(
        422,
        "QUOTE_INVALID",
        "The payment fee has changed",
        "Send a different expected fee.",
      ),
      503: unavailable,
    },
    "Open the returned hosted URL in a top-level browser navigation. Confirm the test payment there. Send the same Idempotency-Key and clientRef on retry after an unknown outcome.",
    [
      {
        title: "Settle Now to the customer's account",
        request: request({
          path: agentPath,
          body: {
            ...pgQuoteInput,
            expectedFee: 500,
            mode: "settle_now",
            accountId: settlementAccountId,
            customerId,
            otpRef,
            clientRef: creditEditRef,
            returnUrl: pgCreate.returnUrl,
          },
          headers: { "Idempotency-Key": creditEditRef },
        }),
        status: 201,
        body: {
          ...pgSession,
          mode: "settle_now",
          accountId: settlementAccountId,
          accountLast4: "4567",
          accountNumber,
          holderName: verifiedName,
          bankName,
          ifsc,
          accountType: "savings",
        },
        scenario:
          "Use a DigiLocker-verified customer with an email and active account, and a payment OTP verified for the same intent. Success pays the net amount to that account.",
      },
    ],
  ),
  getPgPayment: entry(readPath({ agentId, id: txId }), {
    200: [
      outcome(pgPaid, "Use the returned ID after confirming a payment of ₹1,000."),
      outcome(
        { ...pgPayment, status: "failed", reason: "PAYMENT_DECLINED", completedAt: later },
        "Confirm ₹1,001.",
      ),
      outcome(
        pgPayment,
        "Read a new session or confirm ₹1,002 and poll before eight seconds elapse.",
      ),
      outcome(
        { ...pgPayment, status: "expired", reason: "SESSION_EXPIRED", completedAt: later },
        "Read a ₹1,003 session after ten seconds.",
      ),
    ],
    404: error(
      404,
      "PG_PAYMENT_NOT_FOUND",
      "Payment not found",
      "Read a fresh or other agent's payment ID.",
    ),
    422: badPgAgentId,
  }),
  listPgPayments: entry(
    {
      ...readPath(agentPath),
      query: { from: "2026-11-21", to: "2026-11-21", limit: 25 },
    },
    {
      200: outcome(
        { items: [pgPaid], nextCursor: null },
        "Use the IST date of a completed payment.",
      ),
      422: error(422, "VALIDATION_ERROR", "Invalid date range", "Use a range longer than 31 days."),
    },
  ),
  listPgAccounts: entry(readPath(agentPath), {
    200: outcome({ items: [pgActive] }, "Add and verify the example beneficiary first."),
    422: badPgAgentId,
  }),
  addPgAccount: entry(bodyRequest({ verificationId: pgVerificationId }, agentPath), {
    200: outcome(
      pgSavedAccount,
      "Confirm a live `verifyPgBankAccount` result. Confirming it again returns the same account.",
    ),
    404: error(
      404,
      "PG_ACCOUNT_NOT_FOUND",
      "Beneficiary not found",
      "Use a verification ID that is unknown or belongs to another agent.",
    ),
    409: [
      error(
        409,
        "PG_VERIFICATION_EXPIRED",
        "Run penny-drop again",
        "Confirm a verification more than five minutes old.",
      ),
      error(
        409,
        "PG_ACCOUNT_LIMIT",
        "Beneficiary limit reached",
        "Register ten distinct accounts first.",
      ),
    ],
    422: invalid("Send a non-UUID verification ID."),
  }),
  verifyPgAccount: entry(bodyRequest({ otp: "123456" }, { agentId, id: settlementAccountId }), {
    200: outcome(pgActive, "Use the account ID from the add response."),
    404: pgMissingAccount,
    409: error(409, "PG_OTP_EXPIRED", "The beneficiary OTP expired", "Wait until the OTP expires."),
    422: error(
      422,
      "OTP_INVALID",
      "Incorrect beneficiary OTP",
      "Enter a different six-digit code.",
    ),
    429: error(
      429,
      "PG_OTP_LIMIT",
      "Beneficiary OTP attempt limit reached",
      "Submit a fourth OTP after three wrong attempts.",
    ),
  }),
  setPgAccountStatus: entry(
    bodyRequest({ status: "inactive" }, { agentId, id: settlementAccountId }),
    {
      200: outcome(
        { ...pgActive, status: "inactive" },
        "Verify the account first, then deactivate it.",
      ),
      404: pgMissingAccount,
      409: error(
        409,
        "PG_ACCOUNT_NOT_ACTIVE",
        "Verify the beneficiary first",
        "Change the status of a pending account.",
      ),
      422: error(
        422,
        "VALIDATION_ERROR",
        "Invalid account status",
        "Send pending as the desired status.",
      ),
    },
  ),

  listRechargeOperators: entry(readQuery({ kind: "prepaid" }), {
    200: outcome(
      { items: rechargeOperators.map((item) => ({ ...item, kind: "prepaid" })) },
      "Request `kind=prepaid`.",
    ),
    422: invalid("Send `kind=unknown`."),
  }),
  listRechargeCircles: entry(request(), {
    200: outcome({ items: rechargeCircles }, "Call the catalogue route with no query parameters."),
  }),
  lookupRechargeNumber: entry(readQuery({ number: mobile }), {
    200: outcome(
      { operatorCode: "EXAMPLE", circleCode: "KA" },
      "Use the example mobile prefix `98`.",
    ),
    404: error(404, "NOT_FOUND", "Operator not found", "Send `number=6012345678`."),
    422: invalid("Send `number=123`."),
  }),
  listRechargePlans: entry(
    readQuery({ operatorCode: "FICTIONAL", circleCode: "KA" }),
    {
      200: outcome(
        { version: "sim-1", items: rechargePlans },
        "Select `FICTIONAL` and `KA` from the catalogues.",
      ),
      422: invalid("Send the invalid operator code `!`."),
    },
    "A well-formed but unknown operator or circle returns an empty plan list.",
  ),
  listBbpsCategories: entry(request(), {
    200: outcome(
      {
        items: names([
          ["electricity", "Electricity"],
          ["water", "Water"],
          ["gas", "Gas"],
          ["broadband", "Broadband"],
          ["credit_card", "Credit card"],
        ]),
      },
      "Call the catalogue route with no query parameters.",
    ),
  }),
  listBbpsBillers: entry(
    readQuery({ category: "electricity", q: "cedar-power" }),
    {
      200: outcome(
        {
          items: [
            {
              id: "cedar-power",
              name: "Cedar Power",
              category: "electricity",
              fetchRequired: true,
              amountRule: "exact",
              params: [
                {
                  name: "accountNumber",
                  label: "Account number",
                  regex: "[0-9]{8,12}",
                  required: true,
                  maxLength: 12,
                },
              ],
            },
          ],
          nextCursor: null,
        },
        "Query for the exact catalogue ID `cedar-power`.",
      ),
      422: error(
        422,
        "VALIDATION_ERROR",
        "Invalid biller cursor",
        "Use `cursor=unknown-biller` with the same filters.",
      ),
    },
    "Keep filters unchanged when advancing the opaque cursor.",
  ),
  fetchBbpsBill: entry(
    bodyRequest(billInput),
    {
      200: outcome(
        bill,
        "Use Cedar Power with the example account. Its fetch reference expires after five minutes.",
      ),
      404: error(
        404,
        "BILL_NOT_FOUND",
        "Bill not found",
        "Use an otherwise-valid account number ending in `0000`.",
      ),
      422: error(
        422,
        "VALIDATION_ERROR",
        "Invalid biller or account details",
        'Keep Cedar Power and send `accountNumber: "123"` in `params`.',
      ),
    },
    "The simulator returns a fresh reference on each successful fetch. An account ending in `9999` yields a 200 with an already-expired fetch reference.",
  ),
  quoteBbpsPayment: entry(
    bodyRequest({ ...billInput, agentId, fetchRef, billAmount: bill.amount }),
    {
      200: outcome(
        {
          quoteRef,
          billAmount: bill.amount,
          fee: 500,
          total: 49100,
          payerRequired: false,
          expiresAt: expiry,
        },
        "Fetch an exact Cedar Power bill and quote its amount before the fetch expires.",
      ),
      422: error(
        422,
        "VALIDATION_ERROR",
        "Fetch the current bill and check the amount",
        "Change the bill amount for the exact-amount biller or use an expired fetch reference.",
      ),
    },
    "A payment quote is bound to the authenticated agent, biller, parameters, optional fetch reference and total. Quote quick payments too.",
  ),
  getDmtSender: entry(readPath(senderPath), {
    200: outcome(sender, activate),
    404: missingSender,
  }),
  registerDmtSender: entry(
    bodyRequest({ agentId, mobile, name: sender.name }),
    {
      201: outcome(
        { otpRef },
        "Use a fresh mobile. The simulator issues a registration reference and accepts OTP `123456` for ten minutes.",
      ),
      409: error(
        409,
        "SENDER_EXISTS",
        "Sender already exists",
        activate + " Register that active mobile again.",
      ),
      422: invalid('Set `mobile` to `"123"`.'),
    },
    "Repeating registration while OTP is pending issues another reference.",
  ),
  verifyDmtSender: entry(
    bodyRequest({ otpRef, otp: "123456" }, senderPath),
    {
      200: outcome(sender, "Register a fresh mobile and use its live `otpRef` with OTP `123456`."),
      404: missingSender,
      422: wrongOtp,
    },
    "The successful verification consumes the OTP reference.",
  ),
  startDmtKycOtp: entry(bodyRequest(consent, senderPath), {
    200: outcome({ kycRef }, activate + " Use the example synthetic Aadhaar and consent."),
    404: missingSender,
    409: inactiveSender,
    422: invalid("Set `consent` to `false`."),
  }),
  verifyDmtKycOtp: entry(
    bodyRequest({ kycRef, otp: "123456" }, senderPath),
    {
      200: outcome(verifiedSender, startKyc + " Verify within ten minutes with OTP `123456`."),
      404: missingSender,
      422: wrongOtp,
    },
    "The successful verification consumes the KYC reference.",
  ),
  submitDmtKycBiometric: entry(bodyRequest({ ...consent, ...capture }, senderPath), {
    200: outcome(verifiedSender, activate + " Use a synthetic PID with `qScore` of at least 40."),
    404: missingSender,
    409: inactiveSender,
    422: [
      error(
        422,
        "KYC_FAILED",
        "Biometric verification failed",
        "Use the active sender and a PID with `qScore='39'`.",
      ),
      invalid("Set `consent` to `false`."),
    ],
  }),
  listDmtBeneficiaries: entry(readPath(senderPath), {
    200: outcome({ items: [beneficiary] }, activateAndAdd),
    404: missingSender,
  }),
  addDmtBeneficiary: entry(
    bodyRequest(beneficiaryInput, senderPath),
    {
      201: outcome(
        beneficiary,
        activate + " Add a fresh account without a verification reference.",
      ),
      404: missingSender,
      409: [
        inactiveSender,
        error(
          409,
          "BENEFICIARY_EXISTS",
          "Beneficiary already exists",
          activateAndAdd +
            " Submit the same account and IFSC again without a verification reference.",
        ),
      ],
      422: [
        badVerification,
        error(
          422,
          "VALIDATION_ERROR",
          "Unknown IFSC",
          "Use an active sender and the unlisted, well-formed IFSC `NONE0000001`. Omit `verificationRef`.",
        ),
      ],
    },
    "A valid penny-drop reference is single-use. It can upgrade a matching unverified beneficiary.",
  ),
  deleteDmtBeneficiary: entry(readPath({ id: beneficiaryId }), {
    204: outcome(undefined, activateAndAdd + " Delete the returned beneficiary ID."),
    404: error(
      404,
      "BENEFICIARY_NOT_FOUND",
      "Beneficiary not found",
      "Delete the same ID a second time or use an unknown UUID.",
    ),
  }),
  lookupDmtIfsc: entry(readPath({ ifsc }), {
    200: outcome(
      { ifsc, bank: bankName, branch: "Main Branch" },
      "Use catalogue IFSC `FICT0000001`.",
    ),
    404: error(404, "NOT_FOUND", "IFSC not found", "Use unlisted `NONE0000001`."),
    422: invalid("Use `BAD` as the IFSC path segment."),
  }),
  quoteDmt: entry(
    bodyRequest({ kind: "transfer", senderMobile: mobile, amount: 250000, mode: "imps" }),
    {
      200: outcome(
        { quoteRef, amount: 250000, fee: 3500, total: 253500, expiresAt: expiry },
        activate + " Quote the example IMPS principal.",
      ),
      404: missingSender,
      409: inactiveSender,
      422: invalid("Set the transfer amount to zero."),
    },
    "A new quote gets a fresh reference. Use the transfer quote before its five-minute expiry.",
    [
      variant(
        "Penny-drop fee",
        bodyRequest({ kind: "verify", senderMobile: mobile }),
        200,
        { quoteRef, amount: 0, fee: 300, total: 300, expiresAt: expiry },
        activate + " Request a verification fee quote.",
      ),
    ],
  ),
  listSettlementAccounts: entry(readQuery(agentPath), {
    200: outcome({ items: [account] }, settlementAdd + " List using the same agent."),
    422: invalid("Omit the `agentId` query parameter."),
  }),
  addSettlementAccount: entry(
    bodyRequest({
      agentId,
      accountNumber,
      ifsc,
      verificationRef: otherId,
      holderName: "Ravi Fictional",
      otpVerified: false,
    }),
    {
      201: outcome(
        account,
        settlementVerify +
          " Submit the matching account. If `checkSettlementAccount` returned `otpFlag: 1`, the BFF verifies the agent's OTP and sends `otpVerified: true`.",
      ),
      409: [
        error(
          409,
          "ACCOUNT_EXISTS",
          "Settlement account already exists",
          settlementAdd +
            " Obtain a new successful verification for that account and try adding the duplicate.",
        ),
        error(
          409,
          "ACCOUNT_LIMIT",
          "Three active settlement accounts allowed",
          "Verify and add three distinct accounts for the same agent. Obtain a valid verification for a fourth and submit it.",
        ),
      ],
      422: [
        badVerification,
        error(
          422,
          "VERIFICATION_INVALID",
          "Name mismatch requires OTP verification",
          "Send a holder name that differs from the verified name with `otpVerified: false`.",
        ),
      ],
    },
    "A successful add consumes the verification reference. The account is unavailable for payouts during the 24-hour cooldown.",
  ),
  deleteSettlementAccount: entry(
    readQuery(agentPath, { id: settlementAccountId }),
    {
      204: outcome(undefined, settlementAdd + " Delete as its owning agent."),
      404: missingAccount,
      422: invalid("Omit `agentId` or use a non-UUID `id`."),
    },
    "Repeating delete for the same account and agent returns 204 in the simulator.",
  ),
  quoteSettlement: entry(
    bodyRequest({
      agentId,
      kind: "payout",
      accountId: settlementAccountId,
      mode: "imps",
      amount: 250000,
    }),
    {
      200: outcome(
        { quoteRef, amount: 250000, fee: 600, gst: 108, total: 250708, expiresAt: expiry },
        payoutReady + " Quote the example payout.",
      ),
      404: missingAccount,
      409: error(
        409,
        "ACCOUNT_NOT_READY",
        "Settlement account cannot receive payouts",
        settlementAdd +
          " Quote a payout immediately after adding the account, or after deleting it.",
      ),
      422: [
        error(
          422,
          "AMOUNT_OUT_OF_RANGE",
          "Amount is outside the payout limits for this mode",
          payoutReady + " Send an IMPS principal of 9999 paise.",
        ),
        invalid('Use `mode: "rtgs"` for a payout quote.'),
      ],
    },
    "A payout quote issues a fresh, single-use reference with a five-minute expiry. The verification quote gives the current fee plus GST.",
    [
      variant(
        "Verification fee and GST",
        bodyRequest({ agentId, kind: "verify" }),
        200,
        { quoteRef, amount: 0, fee: 300, gst: 54, total: 354, expiresAt: expiry },
        "Request a verification quote for the example agent.",
      ),
    ],
  ),
  listAepsBanks: entry(request(), {
    200: outcome({ items: banks }, "Call the catalogue route with no query parameters."),
  }),
  getAepsAuthentication: entry(readPath(agentPath), {
    200: [
      outcome(
        { authenticated: false, validUntil: null },
        'Use a fresh agent, or clear its authentication with `POST /_sim/aeps/agent-auth/reset` and `{ "agentIds": [...] }`.',
        "Unauthenticated",
      ),
      outcome(
        { authenticated: true, validUntil: midnight },
        "Authenticate with the example capture and read before midnight IST.",
        "Authenticated",
      ),
    ],
    422: invalid("Use `not-a-uuid` as the agent ID."),
  }),
  authenticateAepsAgent: entry(
    bodyRequest(capture, agentPath),
    {
      200: outcome({ validUntil: midnight }, "Send a synthetic PID with `qScore` at least 40."),
      422: [
        error(
          422,
          "AGENT_AUTH_FAILED",
          "Agent biometric authentication failed",
          "Send a synthetic PID with `qScore='39'`.",
        ),
        invalid("Omit `deviceInfo`."),
      ],
    },
    "The simulator upserts this agent's daily authentication record. Authentication cannot substitute for customer consent on transaction creation.",
  ),
  lookupAgent: entry(
    request({ body: { mobile: "9999000001" } }),
    {
      200: outcome(
        {
          agentId,
          mobile: "9999000001",
          mobileMasked: "XXXXXX0001",
          panMasked: "XXXXXX231F",
          name: "Ravi Fictional",
          status: "pending",
        },
        seedReviews + " Or submit and decide an onboarding application.",
      ),
      404: error(404, "NOT_FOUND", "Agent not found", "Query a mobile or PAN with no agent."),
      422: invalid("Supply both `mobile` and `pan`, neither, or a malformed identifier."),
    },
    "Identifier travels in the JSON POST body so edge logs stay free of PII. Response carries `Cache-Control: no-store`.",
    [
      {
        title: "Look up an agent by PAN",
        request: request({ body: { pan: "ABCDE1231F" } }),
        status: 200,
        ...outcome(
          {
            agentId,
            mobile: "9999000001",
            mobileMasked: "XXXXXX0001",
            panMasked: "XXXXXX231F",
            name: "Ravi Fictional",
            status: "pending",
          },
          seedReviews,
        ),
      },
    ],
  ),
  getWallet: entry(readPath(agentPath), {
    200: outcome(
      { agentId, currency: "INR", balance: 100000, held: 0, available: 100000, asOf: now },
      walletSeed + " Read before any transaction for this agent.",
    ),
    404: missingWallet,
  }),
  getStatement: entry(readQuery({ from, to, limit: 50 }, agentPath), {
    200: outcome(
      {
        items: [
          {
            id: "1",
            transactionId: null,
            direction: "credit",
            amount: 100000,
            balanceAfter: 100000,
            narration: "Adjustment",
            at: now,
          },
        ],
        nextCursor: null,
      },
      walletSeed + " Use a fresh agent and a window containing the seed adjustment.",
    ),
    404: missingWallet,
    422: [
      error(
        422,
        "VALIDATION_ERROR",
        "Invalid statement window",
        "Use an interval longer than 93 days or put `from` after `to`.",
      ),
      error(
        422,
        "VALIDATION_ERROR",
        "Invalid cursor",
        "Pass `cursor=not-a-cursor` with an otherwise-valid window.",
      ),
    ],
  }),
  listRefunds: entry(
    readQuery(
      { ...reportWindow, status: "reversed", services: "recharge,bbps", limit: 25 },
      agentPath,
    ),
    {
      200: outcome(
        { items: [reversedRefund], nextCursor: null },
        agentReportsSeed + " Wait for the seeded recharge ending in amount suffix 14 to reverse.",
      ),
      422: invalid("Set `from` to a date after `to`."),
    },
    "Use inclusive IST dates and a window of up to 31 days. Pass `nextCursor` as `cursor` with the same filters to get the next page.",
  ),
  getRefund: entry(readPath({ ...agentPath, id: reversedRefund.id }), {
    200: outcome(
      {
        ...reversedRefund,
        originalTransaction: {
          id: txId,
          amount: reversedRefund.amount,
          state: "reversed",
          createdAt: now,
        },
        reason: "The partner reversed the payment.",
        refundReference: "SIM-RF-381",
        creditedAt: later,
      },
      "Get a reversed refund ID from the list and pass it with the same agent UUID.",
    ),
    404: error(
      404,
      "NOT_FOUND",
      "Refund not found",
      "Use a well-formed UUID absent from this agent's refunds.",
    ),
    422: invalid("Use a malformed `agentId`."),
  }),
  getCommissionPlan: entry(readPath(agentPath), {
    200: outcome(
      { items: [bbpsCommission] },
      "Read the plan for this agent UUID. The example shows the BBPS entry from the simulator plan.",
    ),
    422: invalid("Use a malformed `agentId`."),
  }),
  getCommissionEarnings: entry(
    readQuery({ ...reportWindow, services: "bbps" }, agentPath),
    {
      200: outcome(
        {
          ...reportWindow,
          earned: 324,
          items: [{ service: "bbps", earned: 324, transactionCount: 2 }],
        },
        agentReportsSeed +
          " Query BBPS for that date once both seeded bill payments have succeeded.",
      ),
      422: invalid("Send a service code outside the payment catalogue, such as `services=credit`."),
    },
    "Earnings are gross paise before TDS. When there are no contributing transactions, Core returns zero and an empty list.",
  ),
  getAgentKyc: entry(
    readPath(agentPath),
    {
      200: [
        outcome(kycNotStarted, kycReset + "Read straight away.", "Not started"),
        outcome(
          {
            ...kycNotStarted,
            status: "in_progress",
            session: kycOtpSession,
          },
          kycStarted + "Read again before verifying.",
          "OTP step open",
        ),
        outcome(kycVerified, "Complete the example eKYC flow, then read.", "Verified"),
        outcome(
          {
            ...kycVerified,
            status: "rekyc_due",
            rekycDueAt: "2026-11-20T09:00:00.000Z",
            partners: [{ ...kycVerified.partners[0], status: "rekyc_due" }],
          },
          'Set the state with `POST /_sim/kyc/state` and `"state": "rekyc_due"`.',
          "Re-KYC due",
        ),
        outcome(
          {
            ...kycNotStarted,
            status: "rejected",
            reason: {
              code: "KYC_DOCUMENT_MISMATCH",
              message: "The name on the Aadhaar does not match the agent record",
            },
            partners: [
              {
                code: "fictional-bank",
                name: "Fictional Bank",
                status: "rejected",
                rekycDueAt: null,
                reason: {
                  code: "KYC_DOCUMENT_MISMATCH",
                  message: "The name on the Aadhaar does not match the agent record",
                },
              },
            ],
          },
          'Set the state with `POST /_sim/kyc/state` and `"state": "rejected"`, or complete eKYC with Aadhaar `234567890032`.',
          "Rejected",
        ),
      ],
      422: invalid("Use `not-a-uuid` as the agent ID."),
    },
    '`status` is `in_progress` while an eKYC session is open, unless the agent is already verified (then the status stays `verified` or `rekyc_due`). `session` lets a client resume after a reload. `partners` lists the status per partner bank. Re-KYC is due when `status` is `rekyc_due`; the same start call then opens a session with `mode: "rekyc"`.',
  ),
  startAgentKycOtp: entry(
    kycStart,
    {
      200: outcome(kycOtpSession, kycReset + "Send the example Aadhaar."),
      409: error(
        409,
        "KYC_ALREADY_VERIFIED",
        "KYC is already verified",
        "Start eKYC for an agent that finished it and is not due for re-KYC.",
      ),
      422: [
        error(
          422,
          "KYC_AADHAAR_INVALID",
          "Aadhaar number not found",
          "Send the test Aadhaar `234567890009`.",
        ),
        invalid("Send an Aadhaar number that fails the Verhoeff check, or `consent: false`."),
      ],
      429: kycCooldown,
      503: kycBankDown("Send the test Aadhaar `234567890013`."),
    },
    "The Aadhaar number and the PID data are passed through only: Core must not log them. Core sends the OTP to the mobile number linked to the Aadhaar and keeps one open session per agent; a new start replaces the old session. `429 KYC_OTP_COOLDOWN` is shown here for completeness; a start after a previous session is not rate limited by the simulator. The simulator picks the outcome from the Aadhaar number: `234567890009` is not found (422), `234567890013` and `234567890050` simulate a bank outage (503 at the OTP step and at the biometric step), `234567890021` fails the biometric match, `234567890032` ends rejected, and `234567890045` reports an unregistered device. Any other valid number succeeds. The OTP is valid for 10 minutes; the simulator accepts `123456`.",
  ),
  resendAgentKycOtp: entry(
    bodyRequest({ sessionRef: kycSessionRef }, agentPath),
    {
      200: outcome(
        { ...kycOtpSession, sendsLeft: 1 },
        kycStarted +
          "Wait 30 seconds (or set `expire_otp` with `POST /_sim/kyc/state`) and resend.",
      ),
      404: missingKycSession,
      409: kycOtpState,
      422: invalid("Send a `sessionRef` that is not a UUID."),
      429: [kycCooldown, kycOtpLimit],
      503: kycBankDown(
        "Install a one-use outage rule on the real bank gateway; the simulator has no trigger for resend.",
      ),
    },
    "A resend resets the wrong-OTP counter and the 10 minute expiry. Core allows three sends per session (the start counts as one) with a 30 second cooldown, and answers `429` with `Retry-After` for both limits.",
  ),
  verifyAgentKycOtp: entry(
    bodyRequest(kycOtpBody, agentPath),
    {
      200: outcome(kycBiometricSession, kycStarted + "Verify with the OTP `123456`."),
      404: missingKycSession,
      409: kycOtpState,
      422: [
        error(422, "KYC_OTP_INVALID", "Invalid OTP", kycStarted + "Verify with the OTP `000000`."),
        error(
          422,
          "KYC_OTP_EXPIRED",
          "The OTP has expired. Request a new one",
          kycStarted + 'Call `POST /_sim/kyc/state` with `"state": "expire_otp"`, then verify.',
        ),
        invalid("Send an OTP that does not have six digits."),
      ],
      429: kycOtpLimit,
      503: kycBankDown("The simulator has no trigger for a bank outage at verification."),
    },
    'Three wrong OTPs lock the session until the agent resends (`429 KYC_OTP_LIMIT`). A successful verify moves the session to `step: "biometric"`.',
  ),
  submitAgentKycBiometric: entry(
    bodyRequest(kycBiometricBody, agentPath),
    {
      200: outcome(
        kycVerified,
        kycVerifiedSeed + "Submit the example capture with `qScore` at least 40.",
      ),
      404: missingKycSession,
      409: error(
        409,
        "KYC_SESSION_STATE",
        "Verify the Aadhaar OTP first",
        kycStarted + "Submit the capture before verifying the OTP.",
      ),
      422: [
        error(
          422,
          "KYC_BIOMETRIC_MISMATCH",
          "The fingerprint did not match",
          kycVerifiedSeed + "Send a PID with `qScore='39'`, or start with Aadhaar `234567890021`.",
        ),
        error(
          422,
          "KYC_DEVICE_NOT_REGISTERED",
          "The biometric device is not registered",
          kycVerifiedSeed +
            "Send `deviceInfo.dc` starting with `UNREG`, or start with Aadhaar `234567890045`.",
        ),
        invalid("Omit `deviceInfo`."),
      ],
      503: kycBankDown("Start with the test Aadhaar `234567890050`, verify the OTP, then submit."),
    },
    'The PID block is single use: after any failure the agent must capture again. Core keeps the Aadhaar from the start call, so it is not sent again. A rejected review returns `200` with `status: "rejected"` and a `reason` (start with Aadhaar `234567890032`). A success sets `rekycDueAt` one year ahead.',
  ),
  listPartnerKyc: entry(
    readQuery({ limit: 25 }, agentPath),
    {
      200: outcome(
        {
          items: [
            {
              id: kycPartnerId,
              name: "Asha Fictional",
              mobileMasked: "XXXXXX1001",
              status: "not_started",
              reason: null,
              updatedAt: now,
            },
          ],
          nextCursor: null,
        },
        'Seed with `POST /_sim/kyc/partners` and `{ "agentId" }`, then list. The simulator seeds four items; the verified one is not listed.',
      ),
      403: error(
        403,
        "KYC_PARTNER_NOT_ALLOWED",
        "This agent does not manage partner KYC",
        "List for an agent that was never seeded with `POST /_sim/kyc/partners`.",
      ),
      422: invalid("Send `limit=0` or a cursor that was not issued by this list."),
    },
    "Lists only managed agents whose KYC is not yet verified (`not_started`, `in_progress`, `rejected`), newest update first. Core answers `403` when the agent does not manage anyone. The BFF also gates the route by the agent role.",
  ),
  getAgentKycRecord: entry(
    readPath(agentPath),
    {
      200: outcome(
        kycRecord,
        "Read for any agent. The simulator seeds sections and five documents per agent, including one type clients have never seen.",
      ),
      404: missingKycRecord,
      422: invalid("Send a malformed agent ID."),
    },
    "Core decides which sections, fields and document types exist and supplies their labels; clients render whatever comes back. Core masks sensitive values (Aadhaar shows the last four digits only, `masked: true`). The BFF never receives the full Aadhaar number, PID data or raw bank account numbers.",
  ),
  getAgentKycDocument: entry(
    readPath(kycDocumentPath),
    {
      200: outcome(
        kycFile,
        "Read a `documentId` from the record. Files are at most 5 MiB decoded.",
      ),
      404: missingKycDocument,
      422: invalid("Send a document ID with characters outside letters, digits, `_` and `-`."),
    },
    "The file is base64 in JSON. `contentType` is one of `application/pdf`, `image/jpeg`, `image/png`, `image/webp`; the BFF refuses anything else. `sizeBytes` must equal the decoded length.",
  ),
  getPartnerKycRecord: entry(
    readPath(kycPartnerRecordPath),
    {
      200: outcome(
        kycRecord,
        "Seed with `POST /_sim/kyc/partners`, take a partner ID from the list, then read its record.",
      ),
      403: notManagedPartner,
      404: missingKycRecord,
      422: invalid("Send a malformed partner ID."),
    },
    "Same shape as the agent's own record. Core answers `403 KYC_PARTNER_NOT_ALLOWED` when the partner is not managed by the calling agent.",
  ),
  getPartnerKycDocument: entry(
    readPath(kycPartnerDocumentPath),
    {
      200: outcome(kycFile, "Read a `documentId` from the partner's record."),
      403: notManagedPartner,
      404: missingKycDocument,
      422: invalid("Send a malformed partner ID or document ID."),
    },
    "Same file shape as `getAgentKycDocument`, with the same managed-partner check.",
  ),
  listKycReviewChanges: entry(
    readQuery({ limit: 100 }),
    {
      200: outcome(
        {
          items: [
            {
              type: "kyc_review_decided",
              reviewId: reviewSummary.reviewId,
              agentId: reviewSummary.agentId,
              applicationId: null,
              applicationKind: null,
              outcome: "approved",
              agentType: "agent",
              distributorRef: null,
            },
          ],
          nextCursor: "1",
        },
        "Decide a KYC review, then read its decision event.",
      ),
      422: invalid("Send an invalid cursor."),
    },
    "Pass nextCursor as after on the next request, including after an empty page.",
  ),
  listKycReviews: entry(
    readQuery({ status: "pending", agentMobile: reviewSummary.agentMobile, limit: 25 }),
    {
      200: outcome({ items: [reviewSummary], nextCursor: null }, seedReviews),
      422: invalid(
        "Supply both `agentMobile` and `agentPan`, or a date range longer than 31 days.",
      ),
    },
    "Dates are inclusive UTC calendar days. Supply both dates or omit both. `agentPan` (uppercase PAN) is mutually exclusive with `agentMobile`. Use the same filters for each cursor page.",
    [
      {
        title: "Filter KYC reviews by agent PAN",
        request: readQuery({ agentPan: "ABCDE1231F", limit: 25 }),
        status: 200,
        ...outcome({ items: [reviewSummary], nextCursor: null }, seedReviews),
      },
    ],
  ),
  getKycReview: entry(readPath(reviewPath), {
    200: outcome(reviewDetail, seedReviews + " Read an ID from the pending list."),
    404: missingReview,
    422: invalid("Send a malformed review ID."),
  }),
  getKycReviewDocument: entry(
    readPath(reviewDocumentPath),
    {
      200: outcome(reviewFile, "Read a document ID from review detail."),
      404: [missingReview, missingReviewDocument],
      422: invalid("Send a malformed document ID."),
    },
    "The file uses the same media types, signature and size checks as the other KYC document operations.",
  ),
  classifyKycReviewDocument: entry(
    reviewWrite(reviewClassification, reviewDocumentPath),
    {
      200: outcome(
        { document: { ...reviewDocuments[0], type: reviewClassification.type }, version: 2 },
        "Set the type on the seeded pending review.",
      ),
      404: [missingReview, missingReviewDocument],
      409: [staleReview, closedReview, replayedReview],
      422: invalid("Omit the required `actorRef` or use an invalid type key."),
      503: unavailable,
    },
    "The response contains the changed document and the new review version.",
  ),
  decideKycReview: entry(
    reviewWrite(reviewApproval, reviewPath),
    {
      200: outcome(
        { ...reviewSummary, status: "approved", version: 3, decidedAt: later },
        "Approve every document after classification.",
      ),
      404: missingReview,
      409: [staleReview, closedReview, replayedReview],
      422: invalid("Omit the required final `remark`."),
      503: unavailable,
    },
    "Send exactly one decision for each document in the review. The case and document outcomes and agent KYC status commit together.",
    [
      {
        title: "Reject a review because a document is unreadable",
        request: reviewWrite(reviewRejection, reviewPath),
        status: 200,
        ...outcome(
          { ...reviewSummary, status: "rejected", version: 3, decidedAt: later },
          "On a pending review at version 2, reject one document using a catalogue reason and approve the rest.",
        ),
      },
    ],
  ),
  correctKycProfile: entry(
    reviewWrite(reviewCorrection, reviewPath),
    {
      200: outcome(
        { ...reviewSummary, reviewId: "kr_correction01", submittedAt: later },
        "Start a new version-1 pending review after approving the source at version 3.",
      ),
      404: missingReview,
      409: [
        error(
          409,
          "KYC_REVIEW_OPEN",
          "The agent already has a pending KYC review",
          "Try a correction while the agent has an open review.",
        ),
        error(
          409,
          "KYC_REVIEW_VERSION_MISMATCH",
          "Use the latest completed KYC review version",
          "Submit an old completed review or stale version when no review is open.",
        ),
        replayedReview,
      ],
      413: error(
        413,
        "PAYLOAD_TOO_LARGE",
        "Payload Too Large",
        "Send a JSON correction request over 14 MiB.",
      ),
      422: invalid(
        "Send an underage date of birth, an unknown reason code or invalid replacement bytes.",
      ),
      503: unavailable,
    },
    "Send the latest completed review ID and version. The actor, reason and source reference are recorded on the new review; the old snapshot stays intact.",
  ),
  listKycReviewReasons: entry(request(), {
    200: outcome(reviewCatalogue, "Read the simulator's seeded active reason catalogue."),
    422: schemaProblem("Send an invalid includeRetired value."),
  }),
  listSubAgentStates: entry(
    readPath(agentPath),
    {
      200: outcome(
        {
          items: [
            { code: "KA", name: "Karnataka" },
            { code: "MH", name: "Maharashtra" },
          ],
        },
        "Call for any agent. The simulator returns all 36 states and union territories; two are shown.",
      ),
      422: invalid("Send a malformed agent ID."),
    },
    "Use `code` in `createSubAgent`. Core owns the list, so the portals do not hard-code it.",
  ),
  listSubAgents: entry(
    readQuery({ limit: 25 }, agentPath),
    {
      200: outcome(
        {
          items: [
            {
              id: subAgentId,
              name: "Asha Fictional",
              mobileMasked: "XXXXXX0001",
              status: "active",
              createdAt: now,
              enabledServices: ["recharge", "bbps"],
            },
          ],
          nextCursor: null,
        },
        subAgentSeed +
          "List with the same agent. Four items come back, newest first; one is shown.",
      ),
      403: notManager,
      422: invalid("Send `limit=0` or a cursor that was not issued by this list."),
    },
    "Newest first. `search` matches the name (case-insensitive, contains) or the last digits of the mobile; `status` filters. Mobiles are always masked to the last four digits. Core answers `403` when the agent is not a manager; the BFF also gates the route by the agent role.",
  ),
  createSubAgent: entry(
    request({
      body: subAgentCreate,
      path: agentPath,
      headers: {
        "Idempotency-Key": subAgentCreate.clientRef,
        traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
      },
    }),
    {
      200: outcome(
        newSubAgent,
        subAgentSeed + "Replay the same body and key; Core returns the current sub-agent.",
      ),
      201: outcome(newSubAgent, subAgentSeed + "Create with the example body."),
      403: notManager,
      409: [
        error(
          409,
          "SUBAGENT_MOBILE_REGISTERED",
          "This mobile number is already registered",
          subAgentSeed +
            "Create with a new key and a mobile that already belongs to any sub-agent.",
        ),
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency conflict",
          "Create successfully, then change a field without changing the key.",
        ),
      ],
      422: [
        invalid("Send a mobile that is not ten digits starting 6 to 9."),
        error(
          422,
          "SUBAGENT_STATE_INVALID",
          "State is not valid",
          subAgentSeed + "Send a `state` code that is not in the states list, such as `ZZ`.",
        ),
        error(
          422,
          "SUBAGENT_PIN_INVALID",
          "PIN code is not valid",
          subAgentSeed + "Send a six-digit `pinCode` ending in `000`, such as `411000`.",
        ),
        error(
          422,
          "VALIDATION_ERROR",
          "Idempotency key must match clientRef",
          "Send an `Idempotency-Key` that differs from `clientRef`.",
        ),
      ],
      503: serviceUnavailable(
        "Use the [HTTP stub](README.md#reproducing-unavailable-responses) for this route.",
      ),
    },
    "A new sub-agent starts `pending` with no services and a limit of 0; it becomes `active` after onboarding. `state` is a code from `listSubAgentStates`. The same `clientRef` with the same body replays (200); the same `clientRef` with a different body is `409 IDEMPOTENCY_CONFLICT`. Mobile numbers are unique across all sub-agents.",
  ),
  getSubAgent: entry(
    readPath(subAgentPath),
    {
      200: outcome(subAgent, subAgentSeed + "Read an ID from the list."),
      403: notManager,
      404: missingSubAgent,
      422: invalid("Send a malformed sub-agent ID."),
    },
    "`services` lists every service the manager has, with this sub-agent's switch. `limit` and `managerLimit` are paise.",
  ),
  setSubAgentStatus: entry(
    bodyRequest({ status: "inactive", reason: "Left the field team" }, subAgentPath),
    {
      200: outcome(
        { ...subAgent, status: "inactive" },
        subAgentSeed +
          "Set an active sub-agent to `inactive`. Repeating the same status returns the current sub-agent.",
      ),
      403: notManager,
      404: missingSubAgent,
      409: error(
        409,
        "SUBAGENT_STATUS_LOCKED",
        "A pending sub-agent cannot be changed yet",
        subAgentSeed + "Set the status of the pending (fourth, `Dev Pending`) sub-agent.",
      ),
      422: invalid("Send `status` other than `active` or `inactive`."),
    },
    "Only `active` and `inactive` can be set. `reason` is optional free text for the audit trail; Core must not echo it in other responses. A `pending` sub-agent cannot be changed.",
  ),
  updateSubAgentServices: entry(
    bodyRequest(
      {
        services: [
          { code: "recharge", enabled: true },
          { code: "bbps", enabled: true },
        ],
        limit: 2500000,
      },
      subAgentPath,
    ),
    {
      200: outcome(subAgent, subAgentSeed + "Update the active sub-agent with the example body."),
      403: notManager,
      404: missingSubAgent,
      422: [
        invalid("Send an empty `services` list or a duplicate service code."),
        error(
          422,
          "SUBAGENT_SERVICE_NOT_ALLOWED",
          "The manager does not have this service",
          subAgentSeed +
            "Send a service code the manager lacks (the seeded manager has `recharge`, `bbps`, `bc` and `aeps`), such as `settlement`.",
        ),
        error(
          422,
          "SUBAGENT_LIMIT_TOO_HIGH",
          "The limit is above the manager's own limit",
          subAgentSeed + "Send `limit` above the manager's limit of 10000000 paise.",
        ),
      ],
    },
    "Only the services listed are changed; the others keep their switch. A service can only be switched on when the manager has it. `limit` is optional, in paise, and may not exceed the manager's own limit (`managerLimit` in the sub-agent).",
  ),
  getUpiLimits: entry(
    readPath(agentPath),
    {
      200: outcome(upiLimits, "Call for any agent. Amounts are paise."),
      403: upiDisabled,
      422: invalid("Send a malformed agent ID."),
    },
    "`minAmount`, `maxAmount` and `step` bound the amount the agent can enter; `dailyUsed` counts today's pending and successful collections (IST) against `dailyMax`. `quickAmounts` drive the quick-select buttons and `qrValiditySeconds` is how long a new QR stays payable.",
  ),
  quoteUpi: entry(
    bodyRequest({ amount: 100000, customerMobile: upiMobile }, agentPath),
    {
      200: outcome(upiQuote, "Quote the example body."),
      403: upiDisabled,
      409: error(
        409,
        "UPI_LIMIT_EXCEEDED",
        "Daily UPI cash withdrawal limit reached",
        "Create collections of 500000 paise until the daily total of 5000000 paise is used, then quote again.",
      ),
      422: [
        invalid("Send a malformed mobile number or a missing amount."),
        upiBadMobile,
        upiBadAmount,
      ],
    },
    "The customer pays `payable` (amount plus the fee) on the QR; the agent hands over `amount` in cash; on success Core credits `walletCredit` (payable plus commission). The quote is not stored: `createUpiCollection` repeats the checks and fails with `QUOTE_INVALID` when the fee changed.",
  ),
  createUpiCollection: entry(
    request({
      body: upiCreate,
      path: agentPath,
      headers: {
        "Idempotency-Key": upiCreate.clientRef,
        traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
      },
    }),
    {
      200: outcome(
        upiCollection,
        "Replay the same body and key; Core returns the current collection.",
      ),
      201: outcome(
        upiCollection,
        "Create with the example body. The simulator pays after 8 seconds.",
      ),
      403: upiDisabled,
      409: [
        error(
          409,
          "UPI_DUPLICATE_COLLECTION",
          "A QR for this customer and amount is already waiting for payment",
          "Create the example collection, then create another with a new key, the same mobile and the same amount while the first is pending.",
        ),
        error(
          409,
          "UPI_LIMIT_EXCEEDED",
          "Daily UPI cash withdrawal limit reached",
          "Create collections until the daily total of 5000000 paise is used, then create another.",
        ),
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency conflict",
          "Create successfully, then change the amount without changing the key.",
        ),
      ],
      422: [
        invalid("Send `consent: false` or omit `consent`."),
        upiBadMobile,
        upiBadAmount,
        error(
          422,
          "QUOTE_INVALID",
          "The fee changed; request a new quote",
          "Send a `payable` that is not amount plus the quoted fee.",
        ),
        error(
          422,
          "VALIDATION_ERROR",
          "Idempotency key must match clientRef",
          "Send an `Idempotency-Key` that differs from `clientRef`.",
        ),
      ],
      503: serviceUnavailable(
        "Use the [HTTP stub](README.md#reproducing-unavailable-responses) for this route.",
      ),
    },
    "`Idempotency-Key` equals `clientRef`. The simulator picks the customer's behaviour from the mobile number: ending `00` never pays (the QR expires), `01` fails, `02` pays after the QR expired (refunded to the customer), anything else pays after 8 seconds. `POST /_sim/upi/scenario` overrides it per agent and `POST /_sim/upi/pay` makes the customer pay now.",
  ),
  listUpiCollections: entry(
    readQuery({ from: "2026-11-21", to: "2026-11-21", limit: 25 }, agentPath),
    {
      200: outcome(
        { items: [upiPaid], nextCursor: null },
        "Create a collection and wait for it to be paid, then list today (IST).",
      ),
      403: upiDisabled,
      422: invalid(
        "Send `to` before `from`, a range over 31 days or a cursor that was not issued by this list.",
      ),
    },
    "Newest first. `from` and `to` are inclusive IST calendar dates (up to 31 days); `status` filters. Core resolves due payments and expiries before answering.",
  ),
  getUpiCollection: entry(
    readPath(upiPath),
    {
      200: outcome(
        upiPaid,
        "Read a collection after the customer paid. A pending one shows `status: pending`.",
      ),
      403: upiDisabled,
      404: upiMissing,
      422: invalid("Send a malformed collection ID."),
    },
    "`status` is `pending`, `success`, `failed`, `expired`, `cancelled`, `late_refunded` or `late_credited`. The portal polls this until the status is final. On `success` the wallet is credited `walletCredit`. A payment that arrives after expiry is `late_refunded` (Core returns the money to the customer) or `late_credited` (Core credits the wallet with `payable`); `reason.code` is `LATE_PAYMENT`.",
  ),
  cancelUpiCollection: entry(
    readPath(upiPath),
    {
      200: outcome(
        {
          ...upiCollection,
          status: "cancelled",
          reason: { code: "CANCELLED", message: "Cancelled by the agent" },
          updatedAt: later,
          completedAt: later,
        },
        "Cancel a pending collection. Repeating the call returns the cancelled collection.",
      ),
      403: upiDisabled,
      404: upiMissing,
      409: [
        error(
          409,
          "UPI_QR_EXPIRED",
          "The QR has expired",
          "Cancel a collection whose QR has expired (use a mobile ending `00` and wait for the validity to pass).",
        ),
        error(
          409,
          "UPI_STATE_INVALID",
          "The collection can no longer be cancelled",
          "Cancel a collection that has already succeeded or failed.",
        ),
      ],
      422: invalid("Send a malformed collection ID."),
    },
    "Only a pending collection can be cancelled. A customer payment that still arrives for a cancelled QR is outside this draft (see the Java questions).",
  ),
  listDeviceCatalogue: entry(
    request(),
    {
      200: outcome(
        {
          items: [
            rdScan,
            {
              id: "matm-pocket",
              name: "Pocket mATM",
              kind: "matm",
              price: 200000,
              deposit: 50000,
              subscription: { name: "mATM service", durationMonths: 12, price: 20000 },
              gst: 39600,
              total: 309600,
              available: true,
            },
            {
              id: "rd-desk",
              name: "RD Desktop Scanner",
              kind: "rd",
              price: 250000,
              deposit: 0,
              subscription: null,
              gst: 45000,
              total: 295000,
              available: false,
            },
          ],
        },
        "Call the simulator catalogue. It seeds one unavailable model.",
      ),
    },
    "All amounts are paise per unit. `total` is price + deposit + subscription + GST for one unit; a booking total is `total` times the quantity.",
  ),
  createDeviceBooking: entry(
    createRequest(bookingRequest),
    {
      200: outcome(
        booking,
        deviceSeed + " Replay the same body and key; Core returns the current booking.",
      ),
      201: outcome(booking, deviceSeed),
      404: error(
        404,
        "DEVICE_NOT_FOUND",
        "Device model not found",
        "Use a `modelId` absent from the catalogue.",
      ),
      409: [
        error(
          409,
          "DEVICE_UNAVAILABLE",
          "Device unavailable",
          "Book `rd-desk`, which the simulator marks unavailable.",
        ),
        error(
          409,
          "DEVICE_PRICE_CHANGED",
          "Device price changed",
          "Send a `total` that is not the catalogue `total` times `quantity`.",
        ),
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency conflict",
          "Create successfully, then change the quantity or address without changing the key.",
        ),
      ],
      422: [
        invalid("Send a postal code that does not have six digits."),
        error(
          422,
          "VALIDATION_ERROR",
          "Idempotency key must match clientRef",
          "Send an `Idempotency-Key` that differs from `clientRef`.",
        ),
      ],
      503: serviceUnavailable(
        "Install a one-use `unavailable` rule for the `devices` service with `POST /_sim/scenarios`, then book with a fresh key.",
      ),
    },
    "A new 201 may hold a booking whose `status` is `failed` (insufficient balance or a failure scenario) or `pending` (a pending scenario; it resolves asynchronously). `payment.state` mirrors the wallet transaction. A reversal scenario moves a booked order to `cancelled` and then `refunded`.",
    [
      variant(
        "Insufficient balance",
        createRequest({ ...bookingRequest, clientRef: otherId }),
        201,
        {
          ...booking,
          id: otherId,
          status: "failed",
          payment: {
            id: otherId,
            state: "failed",
            reason: { code: "INSUFFICIENT_BALANCE", message: "INSUFFICIENT_BALANCE" },
          },
          events: [{ status: "failed", at: now }],
        },
        "Use an agent whose wallet balance is below the booking total.",
      ),
    ],
  ),
  listDeviceBookings: entry(
    readQuery({ limit: 25 }, agentPath),
    {
      200: outcome(
        { items: [bookingSummary], nextCursor: null },
        deviceSeed + " List with the same agent.",
      ),
      422: invalid("Send `limit=0` or a cursor that was not issued by this list."),
    },
    "Newest first. Pass `nextCursor` as `cursor` to get the next page.",
  ),
  getDeviceBooking: entry(readPath({ ...agentPath, id: bookingId }), {
    200: outcome(
      deliveredBooking,
      deviceSeed +
        ' Then call `POST /_sim/devices/dispatch` with `{ "agentId", "id", "status": "delivered" }`, or wait ten minutes.',
    ),
    404: missingBooking,
    422: invalid("Use a malformed `agentId`."),
  }),
  createTransaction: entry(
    createRequest(pay),
    {
      200: outcome(
        paid,
        "Create once, then replay with the same body and key. A replay returns the current state, even after resolution.",
      ),
      201: outcome(paid, paySuccess),
      404: [
        missingWallet,
        missingSender,
        error(
          404,
          "BENEFICIARY_NOT_FOUND",
          "Beneficiary not found",
          "Use a BC transfer with an active sender and an unknown beneficiary UUID.",
        ),
        missingAccount,
        error(
          404,
          "NOT_FOUND",
          "IFSC not found",
          "Use a settlement or BC penny-drop request with the unlisted IFSC `NONE0000001`.",
        ),
      ],
      409: [
        error(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency conflict",
          "Create successfully, then change the amount without changing the key.",
        ),
        inactiveSender,
        error(
          409,
          "AGENT_AUTH_REQUIRED",
          "Authenticate the agent for AePS",
          "Clear daily authentication, then submit the AePS example.",
        ),
        error(
          409,
          "ACCOUNT_NOT_READY",
          "Settlement account cannot receive payouts",
          "Use a payout request for an account still in its cooldown or already deleted.",
        ),
      ],
      422: [
        error(
          422,
          "VALIDATION_ERROR",
          "Idempotency key must match clientRef",
          "Send a different UUID in the `Idempotency-Key` header from the body's `clientRef`.",
        ),
        error(
          422,
          "VALIDATION_ERROR",
          "Unknown AePS bank",
          "Authenticate first. Use the AePS example with an unlisted six-digit IIN.",
        ),
        error(
          422,
          "QUOTE_INVALID",
          "Amount does not match the verification fee",
          "Use the settlement verification variant with amount 355.",
        ),
        badQuote,
        error(
          422,
          "AMOUNT_OUT_OF_RANGE",
          "Amount is outside the payout limits for this mode",
          "This payout check follows quote validation. The public quote API refuses out-of-range principals, so a unit-test fixture must inject an otherwise valid, mode-matching stored quote for an out-of-range principal.",
        ),
      ],
      503: serviceUnavailable(
        "With the example postpaid request, use a fresh key and set `amount` to 29917, or install a matching one-use `unavailable` rule. Look up the key to confirm no transaction was created.",
      ),
    },
    "A new HTTP 201 may contain a pending or failed transaction. See the [simulator outcome table](README.md#transaction-scenarios) for delayed responses, cases that resolve asynchronously, and reversals.",
    [
      variant(
        "Recharge pending",
        createRequest({ ...pay, amount: 29911 }),
        201,
        {
          ...paid,
          amount: 29911,
          state: "pending",
          partnerRef: null,
          result: null,
          completedAt: null,
        },
        walletSeed +
          " Submit a fresh key with paise suffix 11. Poll until success after about three seconds.",
      ),
      variant(
        "Recharge partner decline",
        createRequest({ ...pay, amount: 29913 }),
        201,
        {
          ...paid,
          amount: 29913,
          state: "failed",
          partnerRef: null,
          result: null,
          reason: { code: "PARTNER_DECLINED", message: "PARTNER_DECLINED" },
        },
        walletSeed + " Submit a fresh key with paise suffix 13.",
      ),
      variant(
        "BBPS bill payment",
        createRequest({
          ...pay,
          service: "bbps",
          amount: 49100,
          details: { ...billInput, fetchRef, quoteRef },
        }),
        201,
        {
          ...paid,
          service: "bbps",
          amount: 49100,
          result: {
            bbpsRef: bankRef,
            approvalRef: "APP-" + txId,
            billAmount: bill.amount,
            fee: 500,
          },
        },
        walletSeed +
          " Fetch a Cedar Power bill and quote its exact bill amount. Submit the quoted total and both live references.",
      ),
      variant(
        "BC transfer",
        createRequest({
          ...pay,
          service: "bc",
          amount: 253500,
          details: {
            kind: "transfer",
            senderMobile: mobile,
            beneficiaryId,
            mode: "imps",
            quoteRef,
          },
        }),
        201,
        {
          ...paid,
          service: "bc",
          amount: 253500,
          result: { bankRef, utr: "UTR179525160000042" },
        },
        activateAndAdd +
          " Seed 1000000 paise. Use the beneficiary ID and a live IMPS transfer quote with principal 250000 paise.",
      ),
      variant(
        "BC verification before adding a beneficiary",
        createRequest({
          ...pay,
          service: "bc",
          amount: 300,
          details: { kind: "verify", senderMobile: mobile, account: beneficiaryInput },
        }),
        201,
        {
          ...paid,
          service: "bc",
          amount: 300,
          result: { bankRef, verifiedName: "RAVI FICTIONAL", verificationRef: txId },
        },
        activate +
          " Fund the wallet and use a fresh key. The successful reference can be passed to the add-beneficiary request.",
      ),
      variant(
        "Settlement verification",
        createRequest({
          ...pay,
          service: "settlement",
          amount: 354,
          details: { kind: "verify", account: { accountNumber, ifsc } },
        }),
        201,
        {
          ...paid,
          id: otherId,
          service: "settlement",
          amount: 354,
          result: { bankRef, verifiedName, verificationRef: otherId },
        },
        walletSeed +
          " Use the current fee plus GST from the verification quote. Keep the returned `verificationRef`.",
      ),
      variant(
        "Settlement payout",
        createRequest({
          ...pay,
          service: "settlement",
          amount: 250708,
          details: { kind: "payout", accountId: settlementAccountId, mode: "imps", quoteRef },
        }),
        201,
        {
          ...paid,
          service: "settlement",
          amount: 250708,
          result: { bankRef, utr: "UTR179525160000042" },
        },
        payoutReady +
          " Seed 1000000 paise. Get a live IMPS payout quote with principal 250000 paise and submit its total.",
      ),
      variant(
        "AePS balance enquiry",
        createRequest({
          ...pay,
          service: "aeps",
          amount: 0,
          details: {
            kind: "balance",
            iin: "900001",
            customerMobile: mobile,
            ...consent,
            ...capture,
          },
        }),
        201,
        {
          ...paid,
          service: "aeps",
          amount: 0,
          result: { rrn: bankRef, bankName: "Acorn Bank", aadhaarMasked, balance: 100500000 },
        },
        "Authenticate the agent first and seed its wallet. Submit the synthetic customer capture, bank IIN and requested balance kind.",
      ),
      variant(
        "New credit request",
        createRequest(credit),
        201,
        creditPending,
        walletSeed +
          " Use a unique UTR and future deadline. The credit starts pending until explicitly decided.",
      ),
    ],
  ),
  listTransactions: entry(
    readQuery({ service: "recharge", updatedFrom: from, updatedTo: to, limit: 100 }),
    {
      200: outcome(
        { items: [paid], nextCursor: null },
        "Create one successful recharge and list that service across a window containing its update. Use an isolated simulator for the one-item result.",
      ),
      422: [
        error(
          422,
          "VALIDATION_ERROR",
          "Invalid transaction window",
          "Use an update window greater than 31 days or put `updatedFrom` after `updatedTo`.",
        ),
        error(
          422,
          "VALIDATION_ERROR",
          "Invalid cursor",
          "Send `cursor=not-a-cursor` with valid filters.",
        ),
      ],
    },
  ),
  decideTransaction: entry(
    bodyRequest(
      { decision: "approve", decidedBy: otherId, note: "Bank transfer matched" },
      { id: creditId },
    ),
    {
      200: outcome(
        approved,
        "Create the example credit, then approve using its live Core ID. Approval posts one wallet credit.",
      ),
      404: missingTransaction,
      409: error(
        409,
        "ALREADY_DECIDED",
        "Credit request already decided",
        "Approve the pending request, then try cancelling the same ID.",
      ),
      422: [
        error(
          422,
          "VALIDATION_ERROR",
          "Only credit requests can be decided",
          "Pass a known recharge transaction ID to the decision route.",
        ),
        invalid('Send `decision: "reject"` without `reasonCode`.'),
      ],
    },
    "Repeating a compatible decision returns the current transaction. Cancel and reject do not post a wallet credit.",
  ),
  listTransactionChanges: entry(
    readQuery({ after: "0", limit: 100 }),
    {
      200: [
        outcome(
          { items: [paid], nextCursor: "1" },
          "In a fresh simulator database, create one successful transaction and read after cursor 0.",
        ),
        outcome(
          { items: [], nextCursor: "0" },
          "In a fresh simulator database, read after cursor 0 before creating any transaction.",
          "Empty page",
        ),
      ],
      422: error(422, "VALIDATION_ERROR", "Invalid cursor", "Set `after=invalid`."),
    },
    "Feed entries use the transaction's latest state at read time. Keep the returned cursor even when the page is empty.",
  ),
  getTransaction: entry(readPath({ id: txId }), {
    200: [
      outcome(paid, "Create the example successful recharge, then use its returned Core ID."),
      outcome(
        {
          ...paid,
          amount: 29914,
          state: "reversed",
          updatedAt: later,
          reversedAt: later,
          reason: { code: "PARTNER_REVERSED", message: "PARTNER_REVERSED" },
        },
        walletSeed + " Create a recharge with suffix 14. Wait for the resolver and read by its ID.",
        "Reversed transaction",
      ),
    ],
    404: missingTransaction,
  }),
  findTransaction: entry(readPath({ clientRef }), {
    200: outcome(
      paid,
      "Create a successful recharge and query with its original `clientRef`. For a timed-out create, use the same lookup to recover the committed transaction.",
    ),
    404: missingTransaction,
  }),
};
