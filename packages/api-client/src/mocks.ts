import { delay, http, HttpResponse } from "msw";
import { createAepsMocks } from "./aeps-mocks";
import { agentReportHandlers } from "./agent-report-mocks";
import { createBbpsMocks } from "./bbps-mocks";
import { dashboardSummaryFixture } from "./dashboard-mocks";
import { rechargeHandlers, rechargeMockDetails } from "./recharge-mocks";
import { creditHandlers } from "./credit-mocks";
import { deviceHandlers } from "./devices-mocks";
import { downloadHandlers } from "./downloads-mocks";
import { subAgentHandlers } from "./subagents-mocks";
import { cmsHandlers } from "./cms-mocks";
import { networkHandlers } from "./network-mocks";
import { insuranceHandlers } from "./insurance-mocks";
import { pgHandlers } from "./pg-mocks";
import { upiHandlers } from "./upi-mocks";
import { kycHandlers, type KycMockStatus } from "./kyc-mocks";
import { profileHandlers } from "./profile-mocks";
import { dmtHandlers, dmtVerificationTrigger, type DmtReceiptSource } from "./dmt-mocks";
import { mockOutcomeMessage } from "./mock-messages";
import {
  recentReportTransactions,
  reportCmsPaymentDetail,
  reportLicPaymentDetail,
  reportNetworkTransferDetail,
  reportPgPaymentDetail,
  reportsHandlers,
  reportTransactionDetail,
  reportUpiCollectionDetail,
} from "./reports-mocks";
import { createSettlementMocks } from "./settlement-mocks";
import { loginHistoryHandlers } from "./login-history-mocks";
import { createHandlers as generatedHandlers } from "./generated-handlers";
import type {
  ChangePasswordApiArg,
  ChangePinApiArg,
  ChangeTpinApiArg,
  CreateSupportTicketApiArg,
  CreateSupportTicketApiResponse,
  CreateTransactionApiArg,
  GetHomeApiResponse,
  GetProfileApiResponse,
  GetTransactionApiResponse,
  GetWalletApiResponse,
  GetWalletStatementApiResponse,
  IssueFactorOtpApiResponse,
} from "./generated-api";

type Method = "otp" | "pin";
type Setup = "password_change" | "pin_setup" | "tpin_setup";
export type AuthMockScenario =
  | "success"
  | "empty-list"
  | "unauthorized"
  | "duplicate-utr"
  | "invalid-credentials"
  | "captcha-invalid"
  | "rate-limit"
  | "otp-expired"
  | "otp-limit"
  | "otp-resend-limit"
  | "session-expired"
  | "transaction-retry"
  | "aeps-withdrawal-declined"
  | "aeps-withdrawal-pending-decline"
  | "bbps-not-enabled"
  | "recharge-not-enabled"
  | "settlement-not-enabled"
  | "server-error"
  | "pending-otp"
  | "pending-pin"
  | "first-login"
  | "password-change";

const id = "00000000-0000-4000-8000-000000000001";
const code = "123456";
const otpLifetime = 300;
const resendCooldown = 30;
type MockOtp = { challenge: IssueFactorOtpApiResponse; expiresAt: number; attemptsLeft: number };
type MockAuth = {
  scenario: string;
  state: "anonymous" | "pending" | "active";
  required: Setup[];
  factorOtp?: MockOtp;
  wrongOtps: number;
};

function issueMockOtp(sendsLeft: number): MockOtp {
  return {
    challenge: {
      id: crypto.randomUUID(),
      expiresIn: otpLifetime,
      resendIn: sendsLeft ? resendCooldown : null,
      sendsLeft,
    },
    expiresAt: Date.now() + otpLifetime * 1000,
    attemptsLeft: 3,
  };
}

function mockSessionStorage() {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}
const ok = { status: "ok" };
const weakPin = (value: string) =>
  /^(.)\1{5}$/.test(value) || "0123456789".includes(value) || "9876543210".includes(value);

const problemMessages = new Map([
  ["NETWORK_NOT_DIRECT_MEMBER", "Select a member of your direct network"],
  ["NETWORK_REVERSAL_NOT_CONSENTED", "This member has not accepted reversal consent"],
  ["NETWORK_REVERSAL_OTP_REQUIRED", "Verify the SMS OTP to accept reversal consent"],
  ["NETWORK_NOT_SENDER", "This account cannot send network transfers"],
  ["NETWORK_RECIPIENT_NOT_FOUND", "Recipient not found"],
  ["NETWORK_RECIPIENT_INACTIVE", "This agent is inactive"],
  ["NETWORK_NOT_CONSENTED", "This agent has not accepted network credit consent"],
  ["NETWORK_LIMIT_EXCEEDED", "Enter an amount within your transfer limit"],
  ["NETWORK_TRANSFER_NOT_FOUND", "Transfer not found"],
  ["NETWORK_CONSENT_CHANGED", "Review the current network credit consent terms"],
  ["CMS_BILLER_NOT_FOUND", "Biller not found"],
  ["CMS_REFERENCE_NOT_FOUND", "No customer reference matches these details"],
  ["CMS_AMOUNT_MISMATCH", "The amount does not match the biller's payment rules"],
  ["CMS_ALREADY_PAID", "This collection has already been paid"],
  ["CMS_PAYMENT_IN_PROGRESS", "A payment is pending for this reference"],
  ["CMS_PAYMENT_NOT_FOUND", "Payment not found"],
  ["LIC_POLICY_NOT_FOUND", "No LIC policy matches these details"],
  ["LIC_ALREADY_PAID", "This LIC premium has already been paid"],
  ["LIC_PAYMENT_IN_PROGRESS", "A payment is pending for this LIC premium"],
  ["LIC_PAYMENT_NOT_FOUND", "Payment not found"],
  ["PG_BIN_UNSUPPORTED", "This card is not supported."],
  ["PG_PAYMENT_NOT_FOUND", "Payment not found."],
  ["PG_ACCOUNT_NOT_FOUND", "Beneficiary not found."],
  ["PG_ACCOUNT_NOT_ACTIVE", "Choose a verified, active beneficiary."],
  ["PG_ACCOUNT_LIMIT", "The beneficiary limit was reached."],
  ["PG_OTP_EXPIRED", "The OTP expired. Add the same beneficiary again to request a new code."],
  ["PG_OTP_LIMIT", "The OTP attempt limit was reached."],
  ["UPI_SERVICE_DISABLED", "UPI cash withdrawal is not enabled for your account."],
  ["UPI_LIMIT_EXCEEDED", "The daily UPI cash withdrawal limit is reached."],
  ["UPI_MOBILE_INVALID", "Enter a valid customer mobile number."],
  ["UPI_QR_EXPIRED", "The QR has expired."],
  ["UPI_DUPLICATE_COLLECTION", "A QR for this customer and amount is already waiting for payment."],
  ["UPI_COLLECTION_NOT_FOUND", "Collection not found."],
  ["UPI_STATE_INVALID", "The collection can no longer be cancelled."],
  ["SUBAGENT_NOT_MANAGER", "Sub-agent management is not available for this account."],
  ["SUBAGENT_NOT_FOUND", "Sub-agent not found."],
  ["SUBAGENT_MOBILE_REGISTERED", "This mobile number is already registered."],
  ["SUBAGENT_STATE_INVALID", "Choose a valid state."],
  ["SUBAGENT_PIN_INVALID", "Enter a valid PIN code."],
  ["SUBAGENT_SERVICE_NOT_ALLOWED", "You can only enable services you have yourself."],
  ["SUBAGENT_LIMIT_TOO_HIGH", "The limit cannot be higher than your own limit."],
  ["SUBAGENT_STATUS_LOCKED", "A pending sub-agent cannot be activated or deactivated yet."],
  ["AGENT_AUTH_FAILED", "Fingerprint verification failed."],
  ["AGENT_AUTH_REQUIRED", "Verify your fingerprint before continuing."],
  ["ALREADY_ACTIVE", "You are already signed in."],
  ["AMOUNT_NOT_ALLOWED", "Enter an amount the biller accepts."],
  ["BENEFICIARY_EXISTS", "This beneficiary already exists."],
  ["BENEFICIARY_NOT_FOUND", "We could not find this beneficiary."],
  ["BILL_NOT_FOUND", "We could not find a bill for these details."],
  ["CAPTCHA_INVALID", "Enter the correct captcha answer."],
  ["CORE_UNAVAILABLE", "The transaction service is temporarily unavailable."],
  ["CREDIT_REQUEST_NOT_FOUND", "We could not find this wallet load request."],
  ["DUPLICATE_UTR", "A request already uses this UTR."],
  ["FILE_TOO_LARGE", "Choose a file that is 1 MB or smaller."],
  ["IDEMPOTENCY_CONFLICT", "This request was already submitted with different details."],
  ["INTERNAL_ERROR", "Something went wrong while processing your request."],
  ["INVALID_CREDENTIALS", "The sign-in details are incorrect."],
  ["INVALID_SLIP", "Upload the deposit slip again."],
  ["KYC_FAILED", "We could not verify the sender's identity."],
  ["KYC_AADHAAR_INVALID", "The Aadhaar number was not found. Check it and try again"],
  ["KYC_ALREADY_VERIFIED", "KYC is already verified"],
  ["KYC_SESSION_NOT_FOUND", "The eKYC session was not found. Start again"],
  ["KYC_SESSION_STATE", "That step is not available for this eKYC session"],
  ["KYC_OTP_INVALID", "The OTP is not correct"],
  ["KYC_OTP_LIMIT", "OTP limit reached. Start again later"],
  ["KYC_BIOMETRIC_MISMATCH", "The fingerprint did not match. Capture it again"],
  ["KYC_DEVICE_NOT_REGISTERED", "This biometric device is not registered. Use a registered device"],
  ["MONEY_COOLDOWN", "Transactions are temporarily blocked after a TPIN change."],
  ["NOT_CANCELLABLE", "This request can no longer be cancelled."],
  ["NOT_FOUND", "We could not find a match for these details."],
  ["NOT_READY", "The service is temporarily unavailable. Please try again."],
  ["OTP_EXPIRED", "This OTP has expired. Request a new one."],
  ["OTP_INVALID", "The OTP you entered is incorrect."],
  ["OTP_LIMIT_REACHED", "You have reached the OTP limit."],
  ["PAYLOAD_TOO_LARGE", "The fingerprint scan is too large."],
  ["PIN_INVALID", "The PIN you entered is incorrect."],
  ["PIN_TOO_WEAK", "Choose a PIN without repeated or consecutive digits."],
  ["PROOF_INVALID", "The recovery details could not be verified."],
  ["RATE_LIMITED", "Too many attempts. Please wait and try again."],
  ["SENDER_EXISTS", "This sender is already registered."],
  ["SENDER_NOT_ACTIVE", "Activate this sender before continuing."],
  ["SENDER_NOT_FOUND", "We could not find this sender."],
  ["SERVICE_NOT_ENABLED", "This service is unavailable for your account."],
  ["SERVICE_UNAVAILABLE", "This service is temporarily unavailable."],
  ["SESSION_EXPIRED", "Your session has expired. Please sign in again."],
  ["TPIN_INVALID", "The TPIN you entered is incorrect."],
  ["TPIN_REQUIRED", "Enter your TPIN to continue."],
  ["TPIN_SAME_AS_PIN", "Choose a TPIN that differs from your PIN."],
  ["TPIN_SETUP_REQUIRED", "Set up your TPIN before continuing."],
  ["TRANSACTION_NOT_FOUND", "We could not find this transaction."],
  ["TWO_FACTOR_REQUIRED", "Complete two-factor verification to continue."],
  ["UNSUPPORTED_FILE", "Choose a supported deposit slip file."],
  ["VALIDATION_ERROR", "Check the details you entered and try again."],
]);

const homeFixture: GetHomeApiResponse = {
  tiles: [
    {
      code: "recharge",
      titleKey: "services.recharge",
      icon: "smartphone",
      route: "/recharge",
      remote: "recharge",
      available: true,
      incident: null,
    },
    {
      code: "bbps",
      titleKey: "services.bbps",
      icon: "receipt",
      route: "/bbps",
      remote: "bbps",
      available: true,
      incident: null,
    },
    {
      code: "bc",
      titleKey: "services.bc",
      icon: "bank",
      route: "/dmt",
      remote: "dmt",
      available: true,
      incident: null,
    },
    {
      code: "settlement",
      titleKey: "services.settlement",
      icon: "swap",
      route: "/settlement",
      remote: "settlement",
      available: true,
      incident: null,
    },
    {
      code: "aeps",
      titleKey: "services.aeps",
      icon: "fingerprint",
      route: "/aeps",
      remote: "aeps",
      available: true,
      incident: null,
    },
    {
      code: "pg",
      titleKey: "services.pg",
      icon: "card",
      route: "/pg",
      remote: "pg",
      available: true,
      incident: null,
    },
    {
      code: "upi",
      titleKey: "services.upi",
      icon: "qr",
      route: "/upi",
      remote: "upi",
      available: true,
      incident: null,
    },
    {
      code: "insurance",
      titleKey: "services.insurance",
      icon: "shield",
      route: "/insurance",
      remote: "insurance",
      available: true,
      incident: null,
    },
    {
      code: "cms",
      titleKey: "services.cms",
      icon: "payments",
      route: "/cms",
      remote: "cms",
      available: true,
      incident: null,
    },
    {
      code: "network",
      titleKey: "services.network",
      icon: "hub",
      route: "/network",
      remote: "network",
      available: true,
      incident: null,
    },
  ],
  banners: [
    {
      id: "pending",
      title: "Check the status before retrying",
      body: "If a payment is pending, check Recent transactions before taking another payment.",
      linkRoute: "#recent-transactions",
    },
  ],
  notices: [
    {
      id: "dmt-window",
      title: "Money transfer maintenance",
      body: "Money transfers may be delayed on Sunday, 22 November, from 2 to 4 am IST.",
      severity: "warning",
    },
    {
      id: "aeps",
      title: "AePS paused",
      body: "AePS is temporarily unavailable while the partner restores service.",
      severity: "critical",
    },
    {
      id: "receipts",
      title: "Keep the transaction reference",
      body: "Use the reference on a receipt when contacting support.",
      severity: "info",
    },
  ],
  recentTransactions: [], // Filled from the report fixtures when served.
};

type HomeMockScenario =
  "success" | "loading" | "empty" | "server-error" | "wallet-error" | "cooldown";
type StatementMockScenario = "success" | "empty" | "server-error";
const walletFixture: GetWalletApiResponse = {
  currency: "INR",
  balance: 1_250_050,
  available: 1_248_050,
  held: 2_000,
  asOf: "2026-11-18T05:15:00Z",
};
// UPI cash withdrawal has no home tile; its entitlement is on for the mock agent.
const enabledServices: string[] = [
  ...homeFixture.tiles.filter(({ available }) => available).map(({ code }) => code),
  "upi",
];

export function createHandlers(
  baseUrl: string,
  selected?: AuthMockScenario,
  selectedHome?: HomeMockScenario,
  selectedStatement?: StatementMockScenario,
  // Persist mock auth across reloads only in the browser worker by default; unit tests opt in.
  options: { persistAuth?: boolean } = {},
) {
  const params = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
  const persist =
    options.persistAuth ?? (typeof navigator !== "undefined" && "serviceWorker" in navigator);
  const storage = persist ? mockSessionStorage() : undefined;
  const storageKey = `rd-api-mock-auth:${baseUrl}`;
  let stored: MockAuth | undefined;
  try {
    const raw = storage?.getItem(storageKey);
    if (raw) stored = JSON.parse(raw) as MockAuth;
  } catch {
    // Mock requests still work when storage is unavailable.
  }
  const scenario = selected ?? params?.get("apiMockScenario") ?? stored?.scenario ?? "success";
  const auth: MockAuth =
    stored?.scenario === scenario
      ? stored
      : {
          scenario,
          state: "anonymous",
          required:
            scenario === "first-login"
              ? ["pin_setup", "tpin_setup"]
              : scenario === "password-change"
                ? ["password_change"]
                : [],
          wrongOtps: 0,
        };
  const persistAuth = () => {
    try {
      storage?.setItem(storageKey, JSON.stringify(auth));
    } catch {
      // Some browser contexts disable storage or enforce a quota.
    }
  };
  function setAuthState(state: MockAuth["state"]) {
    auth.state = state;
    auth.factorOtp = undefined;
    auth.wrongOtps = 0;
    persistAuth();
  }
  persistAuth();
  const homeScenario = selectedHome ?? params?.get("homeMockScenario") ?? scenario;
  const statementScenario = selectedStatement ?? params?.get("statementMockScenario");
  let homeFailures = 0;
  let statementFailures = 0;
  const cooldown = () => new Date(Date.now() + 6 * 60 * 60_000).toISOString();
  let moneyBlockedUntil = homeScenario === "cooldown" ? cooldown() : null;
  // Add ?agentRoleMock=distributor to see the distributor-only screens.
  const role = params?.get("agentRoleMock") === "distributor" ? "distributor" : "agent";
  let pin = "246810";
  let tpin = "135790";
  let password = "fictional-password";
  let tpinChangedAt = "2026-11-17T10:53:00Z";
  let tpinSendsLeft = 3;
  let tpinOtpId: string | undefined;
  const recoveryOtps: Partial<Record<"pin" | "password", MockOtp>> = {};
  // pending-pin offers both factors; the agent picks each time.
  const methods: Method[] = scenario === "pending-pin" ? ["otp", "pin"] : ["otp"];
  const aepsMock = createAepsMocks();
  const bbpsMock = createBbpsMocks();
  const reportsNow = Date.now();
  const transactions = new Map<string, GetTransactionApiResponse>();
  const supportTickets: CreateSupportTicketApiResponse[] = [];
  function summary(view: GetTransactionApiResponse) {
    const copy = {
      ...view,
      message: view.message ?? mockOutcomeMessage(view.service, view.state, view.reason?.code),
    };
    delete copy.receipt;
    delete copy.bbpsReceipt;
    delete copy.dmtReceipt;
    delete copy.aepsReceipt;
    delete copy.settlementReceipt;
    return copy;
  }
  const dmtSource: DmtReceiptSource = {};
  function groupedDmt(view: GetTransactionApiResponse): GetTransactionApiResponse {
    const chunks = dmtSource.chunks?.(view.id);
    if (!chunks) return view;
    const pending = chunks.some(({ state }) => state === "pending");
    const successful = chunks.filter(({ state }) => state === "success");
    const completedAt = pending
      ? null
      : chunks.reduce<string | null>(
          (last, chunk) =>
            chunk.completedAt && (!last || chunk.completedAt > last) ? chunk.completedAt : last,
          null,
        );
    return {
      ...view,
      amount: pending
        ? view.amount
        : successful.reduce((total, chunk) => total + chunk.amount + chunk.fee, 0),
      state: pending ? "pending" : successful.length ? "success" : "failed",
      completedAt,
      updatedAt: completedAt ?? view.updatedAt,
      partnerRef: null,
      dmtReceipt: undefined,
      dmtChunks: chunks.map(({ receipt: _receipt, ...chunk }) => chunk),
    };
  }
  const pendingRecharges = new Map<
    string,
    { at: number; receipt: NonNullable<GetTransactionApiResponse["receipt"]> }
  >();
  const pendingBills = new Map<string, { at: number; final: GetTransactionApiResponse }>();
  function latest(view: GetTransactionApiResponse) {
    if (view.service === "settlement") return settlementMock.latest(view);
    const pendingBill = pendingBills.get(view.id);
    if (pendingBill && Date.now() >= pendingBill.at) return pendingBill.final;
    const pending = pendingRecharges.get(view.id);
    if (!pending || Date.now() < pending.at) return view;
    const completedAt = new Date(pending.at).toISOString();
    return {
      ...view,
      state: "success" as const,
      partnerRef: pending.receipt.operatorRef,
      updatedAt: completedAt,
      completedAt,
      receipt: { ...pending.receipt, completedAt },
    };
  }
  const entitled =
    scenario === "recharge-not-enabled"
      ? enabledServices.filter((code) => code !== "recharge")
      : scenario === "bbps-not-enabled"
        ? enabledServices.filter((code) => code !== "bbps")
        : scenario === "settlement-not-enabled"
          ? enabledServices.filter((code) => code !== "settlement")
          : enabledServices;
  const retriedKeys = new Set<string>();
  const url = (path: string) => baseUrl.replace(/\/$/, "") + path;
  const problem = (status: number, error: string, attemptsLeft?: number, extra?: object) => {
    const message = problemMessages.get(error) ?? "Something went wrong. Please try again.";
    return HttpResponse.json(
      {
        type: "about:blank",
        title: message,
        detail: message,
        status,
        code: error,
        requestId: id,
        attemptsLeft,
        ...extra,
      },
      {
        status,
        headers: {
          "Content-Type": "application/problem+json",
          ...(status === 429 ? { "Retry-After": "60" } : {}),
          ...(status === 503 ? { "Retry-After": "1" } : {}),
        },
      },
    );
  };
  const settlementMock = createSettlementMocks(problem);
  const verifyTpin = (value?: string) =>
    !value
      ? problem(422, "TPIN_REQUIRED")
      : value !== tpin
        ? problem(422, "TPIN_INVALID", 2)
        : null;
  const failure = () =>
    scenario === "server-error"
      ? problem(503, "NOT_READY")
      : scenario === "rate-limit"
        ? problem(429, "RATE_LIMITED")
        : null;
  const session = (required: "pending" | "active") =>
    scenario === "session-expired" || auth.state === "anonymous"
      ? problem(401, "SESSION_EXPIRED")
      : auth.state !== required
        ? problem(
            required === "pending" ? 409 : 403,
            required === "pending" ? "ALREADY_ACTIVE" : "TWO_FACTOR_REQUIRED",
          )
        : null;
  const creditMock = creditHandlers(
    url,
    scenario,
    () =>
      session("active") ??
      (auth.required.length
        ? problem(403, "SETUP_REQUIRED", undefined, { required: auth.required })
        : null),
    problem,
    verifyTpin,
    reportsNow,
  );
  const verify = async (request: Request, expected: Method) => {
    const denied = failure() ?? session("pending");
    if (denied) return denied;
    if (!methods.includes(expected)) return problem(403, "TWO_FACTOR_REQUIRED");
    if (expected === "otp" && scenario === "otp-expired") return problem(422, "OTP_EXPIRED");
    if (expected === "otp" && scenario === "otp-limit") {
      // The exhausted flow ends the pending login on the server.
      setAuthState("anonymous");
      return problem(429, "OTP_LIMIT_REACHED");
    }
    const body = (await request.json()) as { id?: string; code?: string };
    if (expected === "otp") {
      const otp = auth.factorOtp;
      if (!otp || body.id !== otp.challenge.id || Date.now() >= otp.expiresAt || !otp.attemptsLeft)
        return problem(422, "OTP_EXPIRED");
      if (body.code !== code) {
        if (++auth.wrongOtps >= 6) {
          setAuthState("anonymous");
          return problem(429, "OTP_LIMIT_REACHED");
        }
        otp.attemptsLeft--;
        persistAuth();
        return problem(422, "OTP_INVALID", otp.attemptsLeft);
      }
    } else if (body.code !== code) {
      return problem(422, "PIN_INVALID");
    }
    setAuthState("active");
    return HttpResponse.json({ state: "active" });
  };
  return [
    http.get(url("/portal/support/v1/tickets"), ({ request }) => {
      const denied =
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null);
      if (denied) return denied;
      const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
      if (!Number.isInteger(page) || page < 1 || page > 10_000)
        return problem(422, "VALIDATION_ERROR");
      return HttpResponse.json({
        items: supportTickets.slice((page - 1) * 20, page * 20),
        hasMore: page < 10_000 && supportTickets.length > page * 20,
      });
    }),
    http.post(url("/portal/support/v1/tickets"), async ({ request }) => {
      const denied =
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null);
      if (denied) return denied;
      const body = (await request.json()) as Partial<CreateSupportTicketApiArg["body"]> | null;
      const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
      const description = typeof body?.description === "string" ? body.description.trim() : "";
      if (
        subject.length < 3 ||
        subject.length > 120 ||
        description.length < 10 ||
        description.length > 2000
      )
        return problem(422, "VALIDATION_ERROR");
      const nowIso = new Date().toISOString();
      const ticket = {
        reference: crypto.randomUUID(),
        subject,
        status: "open" as const,
        serviceCode: body?.serviceCode ?? null,
        transactionRef: body?.transactionRef ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      supportTickets.unshift(ticket);
      return HttpResponse.json(ticket, { status: 201 });
    }),
    http.get(
      url("/portal/auth/v1/captcha"),
      () =>
        failure() ??
        HttpResponse.json({
          id: crypto.randomUUID(),
          image:
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
          length: 5,
          expiresIn: 300,
        }),
    ),
    http.post(url("/portal/auth/v1/login"), () => {
      const denied = failure();
      if (denied) return denied;
      if (scenario === "invalid-credentials") return problem(401, "INVALID_CREDENTIALS");
      if (scenario === "captcha-invalid") return problem(422, "CAPTCHA_INVALID");
      if (
        scenario.startsWith("pending-") ||
        scenario === "otp-expired" ||
        scenario === "otp-limit" ||
        scenario === "otp-resend-limit"
      ) {
        setAuthState("pending");
        return problem(403, "TWO_FACTOR_REQUIRED");
      }
      setAuthState("active");
      return HttpResponse.json({ state: "active" });
    }),
    http.get(
      url("/portal/auth/v1/me"),
      () =>
        failure() ??
        session("active") ??
        HttpResponse.json({
          id,
          mobile: "9000000001",
          name: "Fictional Agent",
          role,
          entitlements: entitled.map((serviceCode) => ({ serviceCode, enabled: true })),
          agentCode: "10000001",
          required: auth.required,
          moneyBlockedUntil,
        }),
    ),
    http.get(url("/portal/dashboard/v1/home"), async () => {
      const denied = session("active");
      if (denied) return denied;
      if (homeScenario === "loading") await delay(5000);
      // Cover the initial request and its automatic safe retry.
      if (homeScenario === "server-error" && homeFailures++ < 2) {
        return problem(503, "NOT_READY");
      }
      const home =
        scenario === "settlement-not-enabled"
          ? {
              ...homeFixture,
              tiles: homeFixture.tiles.map((tile) =>
                tile.code === "settlement" ? { ...tile, available: false } : tile,
              ),
            }
          : homeFixture;
      return HttpResponse.json(
        homeScenario === "empty"
          ? { tiles: home.tiles, banners: [], notices: [], recentTransactions: [] }
          : {
              ...home,
              notices: home.notices.map((notice, index) => ({
                ...notice,
                publishedAt: new Date(Date.now() - (index + 1) * 3_600_000).toISOString(),
              })),
              recentTransactions: recentReportTransactions(reportsNow),
            },
      );
    }),
    http.get(
      url("/portal/dashboard/v1/dashboard/summary"),
      () =>
        session("active") ??
        HttpResponse.json(dashboardSummaryFixture(new Date(), homeScenario === "empty"), {
          headers: { "Cache-Control": "no-store" },
        }),
    ),
    http.get(url("/portal/wallet/v1/wallet"), async () => {
      const denied = session("active");
      if (denied) return denied;
      if (homeScenario === "loading") await delay(5000);
      if (homeScenario === "wallet-error") return problem(503, "SERVICE_UNAVAILABLE");
      const credits = [...transactions.values()]
        .map(latest)
        .reduce((total, view) => total + (view.aepsReceipt?.amount ?? 0), 0);
      return HttpResponse.json(
        homeScenario === "empty"
          ? { ...walletFixture, balance: credits, available: credits, held: 0 }
          : {
              ...walletFixture,
              balance: walletFixture.balance + credits,
              available: walletFixture.available + credits,
            },
      );
    }),
    http.get(url("/portal/wallet/v1/wallet/statement"), ({ request }) => {
      const denied = session("active");
      if (denied) return denied;
      if (statementScenario === "server-error" && statementFailures++ < 2)
        return problem(503, "CORE_UNAVAILABLE");
      const query = new URL(request.url).searchParams;
      const from = Date.parse(query.get("from") ?? "");
      const to = Date.parse(query.get("to") ?? "");
      if (!Number.isFinite(from) || !Number.isFinite(to) || from > to)
        return problem(422, "VALIDATION_ERROR");
      const cursor = query.get("cursor");
      const amount = 29900;
      const older: GetWalletStatementApiResponse["items"] = [
        {
          id: "3",
          at: new Date(Math.max(from, to - 3 * 3_600_000)).toISOString(),
          narration: "Opening transfer",
          direction: "credit",
          amount: 700_000,
          balanceAfter: 720_000,
          transactionReference: null,
          service: null,
        },
      ];
      const recent: GetWalletStatementApiResponse["items"] = [
        {
          id: "1",
          at: new Date(Math.max(from, to - 3_600_000)).toISOString(),
          narration: "Wallet top-up",
          direction: "credit",
          amount: 500_000,
          balanceAfter: 1_190_100,
          transactionReference: null,
          service: null,
        },
        {
          id: "2",
          at: new Date(Math.max(from, to - 2 * 3_600_000)).toISOString(),
          narration: "Mobile recharge",
          direction: "debit",
          amount,
          balanceAfter: 690_100,
          transactionReference: null,
          service: null,
        },
      ];
      const sort = query.get("sort");
      const direction = query.get("direction");
      const custom = sort === "amount" || direction === "asc";
      const items = custom
        ? [...recent, ...older].sort((left, right) => {
            const key =
              sort === "amount" ? left.amount - right.amount : left.at.localeCompare(right.at);
            return (key || Number(left.id) - Number(right.id)) * (direction === "asc" ? 1 : -1);
          })
        : cursor
          ? older
          : recent;
      return HttpResponse.json(
        statementScenario === "empty"
          ? { items: [], nextCursor: null }
          : { items, nextCursor: cursor || custom ? null : "second-page" },
      );
    }),
    http.get(
      url("/portal/dashboard/v1/profile"),
      () =>
        session("active") ??
        HttpResponse.json({
          id,
          name: "Fictional Agent",
          mobile: "9000000001",
          status: "active",
          role,
          createdAt: "2026-01-01T00:00:00Z",
          entitlements: entitled,
          factors: {
            pinSet: !auth.required.includes("pin_setup"),
            tpinSet: !auth.required.includes("tpin_setup"),
            tpinChangedAt,
          },
          moneyBlockedUntil,
        } satisfies GetProfileApiResponse),
    ),
    http.post(url("/portal/auth/v1/logout"), () => {
      setAuthState("anonymous");
      return HttpResponse.json(ok);
    }),
    ...loginHistoryHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.length
          ? problem(403, "SETUP_REQUIRED", undefined, { required: auth.required })
          : null),
      verifyTpin,
      () => problem(422, "VALIDATION_ERROR"),
      () => setAuthState("anonymous"),
    ),
    ...bbpsMock.handlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (entitled.includes("bbps") ? null : problem(403, "SERVICE_NOT_ENABLED")),
      problem,
    ),
    ...rechargeHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (entitled.includes("recharge") ? null : problem(403, "SERVICE_NOT_ENABLED")),
      problem,
    ),
    http.get(url("/portal/transactions/v1/transactions"), ({ request }) => {
      const denied = session("active");
      if (denied) return denied;
      const query = new URL(request.url).searchParams;
      const service = query.get("service");
      const state = query.get("state");
      const from = Date.parse(`${query.get("from")}T00:00:00+05:30`);
      const to = Date.parse(`${query.get("to")}T00:00:00+05:30`) + 86_400_000;
      const offset = Number(query.get("cursor") ?? 0);
      const items = [...transactions.values()]
        .reverse()
        .map(latest)
        .filter(
          (item) =>
            (!service || service === item.service) &&
            (!state || state === item.state) &&
            Date.parse(item.createdAt) >= from &&
            Date.parse(item.createdAt) < to,
        );
      return HttpResponse.json({
        items: items
          .slice(offset, offset + 25)
          .map(groupedDmt)
          .map(summary),
        nextCursor: items.length > offset + 25 ? String(offset + 25) : null,
      });
    }),
    http.get(url("/portal/transactions/v1/transactions/:id"), ({ params }) => {
      const denied = session("active");
      if (denied) return denied;
      const view = [...transactions.values()].find((item) => item.id === params.id);
      if (view) {
        const current = groupedDmt(latest(view));
        return HttpResponse.json({
          ...current,
          message:
            current.message ??
            mockOutcomeMessage(current.service, current.state, current.reason?.code),
        });
      }
      const seeded = reportTransactionDetail(String(params.id), reportsNow);
      return seeded
        ? HttpResponse.json({
            ...seeded,
            message:
              seeded.message ??
              mockOutcomeMessage(seeded.service, seeded.state, seeded.reason?.code),
          })
        : problem(404, "TRANSACTION_NOT_FOUND");
    }),
    http.post(url("/portal/transactions/v1/transactions"), async ({ request }) => {
      const denied = session("active");
      if (denied) return denied;
      const key = request.headers.get("Idempotency-Key");
      if (!key) return problem(422, "VALIDATION_ERROR");
      if (moneyBlockedUntil && Date.parse(moneyBlockedUntil) > Date.now())
        return problem(403, "MONEY_COOLDOWN");
      const {
        tpin: supplied,
        service,
        amount,
        details,
      } = (await request.json()) as CreateTransactionApiArg["body"];
      if (service === "recharge" && !entitled.includes("recharge"))
        return problem(403, "SERVICE_NOT_ENABLED");
      if (service === "bbps" && !entitled.includes("bbps"))
        return problem(403, "SERVICE_NOT_ENABLED");
      if (service === "aeps" && !entitled.includes("aeps"))
        return problem(403, "SERVICE_NOT_ENABLED");
      if (service === "settlement" && !entitled.includes("settlement"))
        return problem(403, "SERVICE_NOT_ENABLED");
      const recharge = service === "recharge" ? rechargeMockDetails(details, amount) : undefined;
      if (service === "recharge" && !recharge) return problem(422, "VALIDATION_ERROR");
      const rejected = verifyTpin(supplied);
      if (rejected) return rejected;
      const replay = transactions.get(key);
      if (replay) return HttpResponse.json(summary(groupedDmt(latest(replay))), { status: 200 });
      const aeps = service === "aeps" ? aepsMock.receiptDetails(details, amount) : undefined;
      if (service === "aeps") {
        if (!aeps) return problem(422, "VALIDATION_ERROR");
        if (!aepsMock.authenticated()) return problem(409, "AGENT_AUTH_REQUIRED");
      }
      const bbps = service === "bbps" ? bbpsMock.details(details, amount) : undefined;
      if (bbps?.error) return problem(422, bbps.error);
      if (scenario === "transaction-retry" && !retriedKeys.has(key)) {
        retriedKeys.add(key);
        return problem(503, "SERVICE_UNAVAILABLE");
      }
      const now = new Date(Date.now()).toISOString();
      const view: GetTransactionApiResponse = {
        id: crypto.randomUUID(),
        service,
        amount,
        state: "pending",
        reason: null,
        partnerRef: null,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
        reversedAt: null,
        relatedRefundReference: null,
      };
      if (service === "settlement") {
        const failure = settlementMock.create(view, details);
        if (failure) return failure;
      }
      if (recharge) {
        const outcome = amount % 100;
        const { mismatch, ...description } = recharge;
        const operatorRef = "DEMO-" + view.id.slice(0, 8).toUpperCase();
        const receipt = { ...description, amount, operatorRef, completedAt: now };
        if (mismatch || outcome === 13) {
          view.state = "failed";
          view.reason = { code: "PARTNER_DECLINED" };
          view.completedAt = now;
        } else if (outcome === 11) {
          pendingRecharges.set(view.id, { at: Date.now() + 1300, receipt });
        } else {
          view.state = "success";
          view.partnerRef = operatorRef;
          view.completedAt = now;
          view.receipt = receipt;
        }
      }
      if (service === "bc" || aeps) {
        const trigger =
          (service === "bc" ? dmtVerificationTrigger(details) : undefined) ??
          (aeps && details.kind === "withdrawal" && scenario === "aeps-withdrawal-declined"
            ? 13
            : aeps &&
                details.kind === "withdrawal" &&
                scenario === "aeps-withdrawal-pending-decline"
              ? 12
              : amount % 100);
        const delayed = trigger === 11 || trigger === 12;
        const at = Date.now() + (delayed ? 1300 : 0);
        const completedAt = new Date(at).toISOString();
        const failed = trigger === 12 || trigger === 13;
        const bankRef = (aeps ? "RRN-" : "BANK-") + view.id.slice(0, 8).toUpperCase();
        const capturedAeps = aeps?.(bankRef, completedAt);
        const aepsReceipt = failed ? undefined : capturedAeps;
        const handoff =
          failed && aeps && details.kind === "withdrawal"
            ? { service: "upi_cash_withdrawal" as const, amount }
            : undefined;
        const dmtReceipt =
          failed || aeps
            ? undefined
            : dmtSource.build?.(details, amount, bankRef, completedAt, view.id);
        const final: GetTransactionApiResponse = {
          ...view,
          updatedAt: completedAt,
          completedAt,
          ...(aepsReceipt || dmtReceipt
            ? { state: "success", partnerRef: bankRef, aepsReceipt, dmtReceipt }
            : { state: "failed", reason: { code: "PARTNER_DECLINED" }, handoff }),
        };
        if (delayed) pendingBills.set(view.id, { at, final });
        else Object.assign(view, final);
      }
      if (bbps && !bbps.error) {
        const trigger = bbps.billAmount % 100;
        const delayed = trigger === 11 || trigger === 12;
        const at = Date.now() + (delayed ? 1300 : 0);
        const completedAt = new Date(at).toISOString();
        const failed = trigger === 12 || trigger === 13;
        const bbpsRef = "BBPS-" + view.id.slice(0, 8).toUpperCase();
        const final: GetTransactionApiResponse = {
          ...view,
          updatedAt: completedAt,
          completedAt,
          ...(failed
            ? { state: "failed", reason: { code: "PARTNER_DECLINED" } }
            : {
                state: "success",
                partnerRef: bbpsRef,
                bbpsReceipt: {
                  ...bbps,
                  bbpsRef,
                  approvalRef: "DEMO-APPROVAL",
                  amount,
                  completedAt,
                },
              }),
        };
        if (delayed) pendingBills.set(view.id, { at, final });
        else Object.assign(view, final);
      }
      transactions.set(key, view);
      return HttpResponse.json(
        summary(groupedDmt(service === "settlement" ? latest(view) : view)),
        {
          status: 201,
        },
      );
    }),
    http.get(
      url("/portal/auth/v1/2fa"),
      () => failure() ?? session("pending") ?? HttpResponse.json({ methods }),
    ),
    http.post(url("/portal/auth/v1/2fa/otp"), () => {
      const denied = failure() ?? session("pending");
      if (denied) return denied;
      const remaining = auth.factorOtp?.challenge.sendsLeft ?? 3;
      if (!remaining) {
        setAuthState("anonymous");
        return problem(429, "OTP_LIMIT_REACHED");
      }
      auth.factorOtp = issueMockOtp(scenario === "otp-resend-limit" ? 0 : remaining - 1);
      persistAuth();
      return HttpResponse.json(auth.factorOtp.challenge);
    }),
    ...(["otp", "pin"] as const).map((factor) =>
      http.post(url(`/portal/auth/v1/2fa/${factor}/verify`), ({ request }) =>
        verify(request, factor),
      ),
    ),
    ...(["pin", "tpin"] as const).map((kind) =>
      http.post(url(`/portal/auth/v1/${kind}/setup`), () => {
        const denied = failure() ?? session("active");
        if (denied) return denied;
        auth.required = auth.required.filter((item) => item !== `${kind}_setup`);
        persistAuth();
        return HttpResponse.json(ok);
      }),
    ),
    http.post(url("/portal/auth/v1/password/change"), async ({ request }) => {
      const denied = failure() ?? session("active");
      if (denied) return denied;
      const { currentPassword, newPassword } =
        (await request.json()) as ChangePasswordApiArg["body"];
      if (currentPassword !== password) return problem(401, "INVALID_CREDENTIALS");
      password = newPassword;
      auth.required = auth.required.filter((item) => item !== "password_change");
      persistAuth();
      return HttpResponse.json(ok);
    }),
    http.post(url("/portal/auth/v1/pin/change"), async ({ request }) => {
      const denied = failure() ?? session("active");
      if (denied) return denied;
      const { currentPin, newPin } = (await request.json()) as ChangePinApiArg["body"];
      if (weakPin(newPin)) return problem(422, "PIN_TOO_WEAK");
      if (currentPin !== pin) return problem(422, "PIN_INVALID", 2);
      if (newPin === tpin) return problem(422, "TPIN_SAME_AS_PIN");
      pin = newPin;
      return HttpResponse.json(ok);
    }),
    http.post(url("/portal/auth/v1/tpin/change/otp"), () => {
      const denied = failure() ?? session("active");
      if (denied) return denied;
      if (!tpinSendsLeft) return problem(429, "OTP_LIMIT_REACHED");
      tpinSendsLeft--;
      tpinOtpId = crypto.randomUUID();
      return HttpResponse.json({
        id: tpinOtpId,
        expiresIn: otpLifetime,
        sendsLeft: tpinSendsLeft,
        resendIn: tpinSendsLeft > 0 ? resendCooldown : null,
      });
    }),
    http.post(url("/portal/auth/v1/tpin/change"), async ({ request }) => {
      const denied = failure() ?? session("active");
      if (denied) return denied;
      if (auth.required.includes("tpin_setup")) return problem(403, "TPIN_SETUP_REQUIRED");
      const {
        id: challengeId,
        code: supplied,
        newTpin,
      } = (await request.json()) as ChangeTpinApiArg["body"];
      if (challengeId !== tpinOtpId) return problem(422, "OTP_EXPIRED");
      if (supplied !== code) return problem(422, "OTP_INVALID", 2);
      tpinOtpId = undefined;
      if (weakPin(newTpin)) return problem(422, "PIN_TOO_WEAK");
      if (newTpin === pin) return problem(422, "TPIN_SAME_AS_PIN");
      tpin = newTpin;
      tpinChangedAt = new Date().toISOString();
      moneyBlockedUntil = cooldown();
      return HttpResponse.json(ok);
    }),
    ...(["password", "pin"] as const).flatMap((kind) => [
      http.post(url(`/portal/auth/v1/recovery/${kind}`), () => {
        const denied =
          failure() ??
          (kind === "pin"
            ? session("pending")
            : scenario === "captcha-invalid"
              ? problem(422, "CAPTCHA_INVALID")
              : null);
        if (denied) return denied;
        const remaining = recoveryOtps[kind]?.challenge.sendsLeft ?? 3;
        if (!remaining) return problem(429, "OTP_LIMIT_REACHED");
        const otp = issueMockOtp(scenario === "otp-resend-limit" ? 0 : remaining - 1);
        recoveryOtps[kind] = otp;
        return HttpResponse.json(otp.challenge);
      }),
      http.post(url(`/portal/auth/v1/recovery/${kind}/verify`), async ({ request }) => {
        const denied = failure() ?? (kind === "pin" ? session("pending") : null);
        if (denied) return denied;
        if (scenario === "otp-expired") return problem(422, "OTP_EXPIRED");
        if (scenario === "otp-limit") return problem(429, "OTP_LIMIT_REACHED");
        const body = (await request.json()) as { id?: string; code?: string };
        const otp = recoveryOtps[kind];
        if (!otp || body.id !== otp.challenge.id || Date.now() >= otp.expiresAt)
          return problem(422, "OTP_EXPIRED");
        if (body.code !== code) return problem(422, "OTP_INVALID");
        return HttpResponse.json({ resetToken: "a".repeat(43), expiresIn: 180 });
      }),
      http.post(url(`/portal/auth/v1/recovery/${kind}/reset`), async ({ request }) => {
        const denied = failure() ?? (kind === "pin" ? session("pending") : null);
        if (denied) return denied;
        const body = (await request.json()) as {
          proof?: { type: "pan" | "dob" | "tpin"; value: string };
          secret?: { type: "pin" | "tpin"; value: string };
          newPassword?: string;
          newPin?: string;
        };
        const demo = { pan: "ABCDE1234F", dob: "1990-01-01", tpin: "135790" };
        if (
          !body.proof ||
          body.proof.value.trim().toUpperCase() !== demo[body.proof.type] ||
          (kind === "password" &&
            (body.proof.type === "tpin" ||
              !body.secret ||
              body.secret.value !== (body.secret.type === "pin" ? "246810" : demo.tpin) ||
              !body.newPassword))
        )
          return problem(422, "PROOF_INVALID");
        if (kind === "pin") {
          if (!body.newPin || weakPin(body.newPin)) return problem(422, "PIN_TOO_WEAK");
          if (body.newPin === demo.tpin) return problem(422, "TPIN_SAME_AS_PIN");
        }
        delete recoveryOtps[kind];
        setAuthState("anonymous");
        return HttpResponse.json(ok);
      }),
    ]),
    ...reportsHandlers(
      url,
      scenario,
      () => session("active"),
      problem,
      reportsNow,
      settlementMock.reportRows,
      entitled,
      creditMock.reportRows,
    ),
    ...agentReportHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      problem,
      entitled,
      reportsNow,
    ),
    ...creditMock.handlers,
    ...profileHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      problem,
      scenario !== "first-login",
    ),
    ...downloadHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      () => problem(404, "NOT_FOUND"),
      entitled,
      scenario === "empty-list",
    ),
    ...kycHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      problem,
      (params?.get("kycMockStatus") as KycMockStatus | null) ?? undefined,
    ),
    ...subAgentHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      verifyTpin,
      problem,
      role === "distributor",
    ),
    ...deviceHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null) ??
        (entitled.includes("aeps") ? null : problem(403, "SERVICE_NOT_ENABLED")),
      verifyTpin,
      problem,
    ),
    ...insuranceHandlers(
      url,
      (write) =>
        failure() ??
        session("active") ??
        (entitled.includes("insurance") ? null : problem(403, "SERVICE_NOT_ENABLED")) ??
        (write && auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      verifyTpin,
      problem,
      (id) => reportLicPaymentDetail(id, reportsNow),
    ),
    ...cmsHandlers(
      url,
      (write) =>
        failure() ??
        session("active") ??
        (entitled.includes("cms") ? null : problem(403, "SERVICE_NOT_ENABLED")) ??
        (write && auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      verifyTpin,
      problem,
      (id) => reportCmsPaymentDetail(id, reportsNow),
    ),
    ...networkHandlers(
      url,
      (write) =>
        failure() ??
        session("active") ??
        (entitled.includes("network") ? null : problem(403, "SERVICE_NOT_ENABLED")) ??
        (write && auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      verifyTpin,
      problem,
      role === "distributor",
      (id) => reportNetworkTransferDetail(id, reportsNow),
    ),
    ...pgHandlers(
      url,
      (write) =>
        failure() ??
        session("active") ??
        (entitled.includes("pg") ? null : problem(403, "SERVICE_NOT_ENABLED")) ??
        (write && auth.required.length ? problem(403, "SETUP_REQUIRED") : null),
      verifyTpin,
      problem,
      storage,
      (id) => reportPgPaymentDetail(id, reportsNow),
    ),
    ...upiHandlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.filter((item) => item !== "tpin_setup").length
          ? problem(403, "SETUP_REQUIRED")
          : null) ??
        (entitled.includes("upi") ? null : problem(403, "SERVICE_NOT_ENABLED")),
      problem,
      (id) => reportUpiCollectionDetail(id, reportsNow),
      (tpin) => (auth.required.length ? problem(403, "SETUP_REQUIRED") : verifyTpin(tpin)),
    ),
    ...dmtHandlers(url, () => session("active"), problem, dmtSource),
    ...settlementMock.handlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (auth.required.length ? problem(403, "SETUP_REQUIRED") : null) ??
        (entitled.includes("settlement") ? null : problem(403, "SERVICE_NOT_ENABLED")),
      verifyTpin,
      code,
    ),
    ...aepsMock.handlers(
      url,
      () =>
        failure() ??
        session("active") ??
        (entitled.includes("aeps") ? null : problem(403, "SERVICE_NOT_ENABLED")),
      problem,
    ),
    ...generatedHandlers(baseUrl),
  ];
}
