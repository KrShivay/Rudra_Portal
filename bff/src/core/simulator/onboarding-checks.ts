import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  hasInheritedAgreement,
  onboardingHostedOrigin,
  type OnboardingApplication,
  type OnboardingDocument,
  type onboardingAadhaarOtpResendSchema,
  type onboardingAadhaarOtpStartSchema,
  type onboardingAadhaarOtpVerifySchema,
  type onboardingBankConsentSchema,
  type onboardingBankStartSchema,
  type onboardingEsignStartSchema,
  type onboardingPanCheckSchema,
  type onboardingPanDeclarationSchema,
  type onboardingWalletStartSchema,
} from "../contract/onboarding.js";
import { lookupIfsc } from "./bc.js";
import { KycRetryError, kycTestAadhaar } from "./kyc.js";
import { samplePdf } from "./kyc-record.js";
import {
  allowCorrection,
  conflict,
  invalid,
  invalidateSigning,
  lockApplication,
  markCorrected,
  mask,
  newDocumentId,
  nowIso,
  saveApplication,
  saveFile,
  sha,
  type Sql,
  type State,
  type Tx,
} from "./onboarding-store.js";

export const fictionalName = "Ravi Fictional";
const alternateName = "Asha Fictional";
const postalDirectory = {
  "560001": { state: "Karnataka", district: "Fictional East", tehsils: ["Cedar", "Juniper"] },
  "110001": { state: "Delhi", district: "Fictional Central", tehsils: ["Example Centre"] },
} satisfies Record<string, { state: string; district: string; tehsils: string[] }>;

export function lookupPincode(pincode: string) {
  const entry = postalDirectory[pincode as keyof typeof postalDirectory];
  if (!entry)
    throw new ApplicationError(404, "NOT_FOUND", "Pincode not found", {
      reason: "SIM_ONBOARDING_PINCODE_UNKNOWN",
    });
  return { pincode, ...entry };
}

const identity = (aadhaarMasked: string) => ({
  aadhaarMasked,
  name: fictionalName,
  dob: "1990-01-01",
  address: {
    line1: "1 Fictional Lane",
    pincode: "560001",
    state: "Karnataka",
    district: "Fictional East",
    tehsil: "Cedar",
  },
  photoPresent: true,
});

export const sameName = (left: string, right: string) =>
  left.trim().replace(/\s+/g, " ").toLowerCase() ===
  right.trim().replace(/\s+/g, " ").toLowerCase();

export function checkPan(state: State, body: z.infer<typeof onboardingPanCheckSchema>) {
  allowCorrection(state, "section", "pan");
  if (state.pan && body.pan && body.pan !== state.pan)
    throw invalid(
      "SIM_ONBOARDING_CORRECTED_PAN_DIFFERS_FROM_APPLICATION",
      "PAN differs from the application",
    );
  const pan = state.pan ?? body.pan;
  if (!pan)
    throw invalid(
      "SIM_ONBOARDING_IMPORTED_REVIEW_PAN_MISSING",
      "Supply PAN for the imported review",
    );
  const masked = mask(pan);
  if (state.app.panMasked && state.app.panMasked !== masked)
    throw invalid(
      "SIM_ONBOARDING_IMPORTED_PAN_DIFFERS_FROM_APPLICATION",
      "PAN differs from the application",
    );
  invalidateSigning(state);
  state.pan = pan;
  state.app.panMasked = masked;
  const name = pan.endsWith("M") ? alternateName : fictionalName;
  state.app.panCheck = {
    status: pan.endsWith("F") ? "inactive" : "active",
    name,
    submittedName: body.name,
    nameMatch: pan.endsWith("F") ? "unavailable" : sameName(name, body.name) ? "match" : "mismatch",
    declaration: null,
  };
  markCorrected(state, "pan");
}

export function declarePanName(state: State, body: z.infer<typeof onboardingPanDeclarationSchema>) {
  allowCorrection(state, "section", "pan");
  const check = state.app.panCheck;
  if (check?.status !== "active" || check.nameMatch !== "mismatch")
    throw conflict("SIM_ONBOARDING_PAN_NAME_MISMATCH_REQUIRED", "A PAN name mismatch is required");
  if (![check.name, check.submittedName].some((name) => sameName(name, body.name)))
    throw invalid(
      "SIM_ONBOARDING_DECLARED_NAME_NOT_IN_PAN_CHECK",
      "Declare one of the two names from the PAN check",
    );
  invalidateSigning(state);
  check.declaration = { name: body.name, acceptedAt: nowIso() };
}

const cooldown = 30_000;
const otpTtl = 600_000;
const maxSends = 3;
const maxAttempts = 3;
const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();

export function startOtp(
  state: State,
  { aadhaar }: z.infer<typeof onboardingAadhaarOtpStartSchema>,
) {
  allowCorrection(state, "section", "aadhaar");
  if (state.app.wallet?.status === "pending")
    throw conflict("SIM_ONBOARDING_OTP_WALLET_PENDING", "The wallet session is still pending");
  if (state.app.aadhaar)
    throw conflict("SIM_ONBOARDING_OTP_AADHAAR_ALREADY_VERIFIED", "Aadhaar is already verified");
  if (state.app.aadhaarOtp && Date.parse(state.app.aadhaarOtp.expiresAt) > Date.now())
    throw conflict("SIM_ONBOARDING_AADHAAR_OTP_ACTIVE", "Reuse the active Aadhaar OTP session");
  if (aadhaar === kycTestAadhaar.notFound)
    throw new ApplicationError(422, "KYC_AADHAAR_INVALID", "Aadhaar number not found", {
      reason: "SIM_ONBOARDING_AADHAAR_LOOKUP_FAILED",
    });
  if (aadhaar === kycTestAadhaar.bankDownOtp)
    throw new KycRetryError(
      503,
      "SERVICE_UNAVAILABLE",
      "Service unavailable",
      5,
      "SIM_ONBOARDING_AADHAAR_OTP_PROVIDER_UNAVAILABLE",
    );
  state.app.aadhaarOtp = {
    sessionRef: randomUUID(),
    aadhaarMasked: mask(aadhaar),
    expiresAt: inMs(otpTtl),
    resendAvailableAt: inMs(cooldown),
    sendsLeft: maxSends - 1,
  };
  state.otp = { sends: 1, attempts: 0, rejected: aadhaar === kycTestAadhaar.rejected };
}

function session(state: State, sessionRef: string) {
  const { aadhaarOtp } = state.app;
  if (!aadhaarOtp || !state.otp || aadhaarOtp.sessionRef !== sessionRef)
    throw new ApplicationError(404, "KYC_SESSION_NOT_FOUND", "Aadhaar OTP session not found", {
      reason: "SIM_ONBOARDING_AADHAAR_OTP_SESSION_MISSING",
    });
  return { view: aadhaarOtp, otp: state.otp };
}

export function resendOtp(
  state: State,
  { sessionRef }: z.infer<typeof onboardingAadhaarOtpResendSchema>,
) {
  allowCorrection(state, "section", "aadhaar");
  const { view, otp } = session(state, sessionRef);
  const wait = Date.parse(view.resendAvailableAt ?? "") - Date.now();
  if (wait > 0)
    throw new KycRetryError(
      429,
      "KYC_OTP_COOLDOWN",
      "Wait before requesting another OTP",
      Math.ceil(wait / 1000),
      "SIM_ONBOARDING_AADHAAR_OTP_RESEND_TOO_EARLY",
    );
  if (otp.sends >= maxSends)
    throw new ApplicationError(429, "KYC_OTP_LIMIT", "OTP send limit reached", {
      reason: "SIM_ONBOARDING_AADHAAR_OTP_SEND_LIMIT",
    });
  otp.sends += 1;
  otp.attempts = 0;
  view.sendsLeft = maxSends - otp.sends;
  view.expiresAt = inMs(otpTtl);
  view.resendAvailableAt = inMs(cooldown);
}

export function verifyOtp(
  state: State,
  { sessionRef, otp: submitted }: z.infer<typeof onboardingAadhaarOtpVerifySchema>,
) {
  allowCorrection(state, "section", "aadhaar");
  const { view, otp } = session(state, sessionRef);
  if (Date.parse(view.expiresAt) <= Date.now())
    throw new ApplicationError(422, "KYC_OTP_EXPIRED", "Aadhaar OTP has expired", {
      reason: "SIM_ONBOARDING_AADHAAR_OTP_EXPIRED",
    });
  if (otp.attempts >= maxAttempts)
    throw new ApplicationError(429, "KYC_OTP_LIMIT", "Request another OTP", {
      reason: "SIM_ONBOARDING_AADHAAR_OTP_ATTEMPTS_EXHAUSTED",
    });
  if (submitted !== "123456") {
    otp.attempts += 1;
    // Returning the problem commits the guess and its replay receipt together.
    return new ApplicationError(422, "KYC_OTP_INVALID", "Invalid Aadhaar OTP", {
      reason: "SIM_ONBOARDING_AADHAAR_OTP_MISMATCH",
    });
  }
  state.app.aadhaarOtp = null;
  state.otp = null;
  if (otp.rejected)
    return new ApplicationError(422, "KYC_FAILED", "Aadhaar verification failed", {
      reason: "SIM_ONBOARDING_AADHAAR_VERIFICATION_REJECTED",
    });
  invalidateSigning(state);
  state.app.aadhaar = identity(view.aadhaarMasked);
  markCorrected(state, "aadhaar");
}

type App = OnboardingApplication;
type AttemptKind = "bankCheck" | "wallet" | "esign";
type Attempt = NonNullable<App[AttemptKind]>;
type PartnerScenario = "success" | "failed" | "cancelled" | "mismatch";
const pendingMs = 1_000;

async function saveAttempt(
  tx: Tx,
  state: State,
  kind: AttemptKind,
  result: Attempt,
  scenario: PartnerScenario,
) {
  await tx`insert into onboarding_attempts (attempt_id, application_id, kind, ready_at, scenario, result)
    values (${result.attemptId}, ${state.app.applicationId}, ${kind},
      ${new Date(Date.now() + pendingMs)}, ${scenario}, ${tx.json(result)})`;
}

type HostedModeRule = {
  kind?: "wallet" | "esign";
  openInBrowser: boolean;
  remaining?: number;
};

let hostedModeRules: HostedModeRule[] = [];

export function setOnboardingHostedMode(rule: HostedModeRule) {
  hostedModeRules = [
    ...hostedModeRules.filter((existing) => existing.kind !== rule.kind),
    { ...rule },
  ];
}

export function resetOnboardingHostedMode() {
  hostedModeRules = [];
}

function consumeOpenInBrowser(kind: "wallet" | "esign"): boolean {
  for (let i = hostedModeRules.length - 1; i >= 0; i -= 1) {
    const rule = hostedModeRules[i]!;
    if (rule.kind && rule.kind !== kind) continue;
    const result = rule.openInBrowser;
    if (rule.remaining !== undefined) {
      rule.remaining -= 1;
      if (rule.remaining <= 0) hostedModeRules.splice(i, 1);
    }
    return result;
  }
  return false;
}

const hosted = (kind: "wallet" | "esign", hostedOrigin: string = onboardingHostedOrigin) => {
  const attemptId = randomUUID();
  const openInBrowser = consumeOpenInBrowser(kind);
  return {
    attemptId,
    redirectUrl: `${hostedOrigin}/_sim/onboarding/hosted/${kind}/${attemptId}`,
    failureCode: null,
    ...(openInBrowser ? { openInBrowser: true } : {}),
  };
};

export async function startWallet(
  tx: Tx,
  state: State,
  body?: Pick<z.infer<typeof onboardingWalletStartSchema>, "returnUrl">,
  hostedOrigin: string = onboardingHostedOrigin,
) {
  allowCorrection(state, "section", "aadhaar");
  const { app } = state;
  if (app.aadhaar || app.wallet?.status === "pending")
    throw conflict(
      "SIM_ONBOARDING_WALLET_UNAVAILABLE_IN_STATE",
      "Aadhaar is verified or the wallet session is still pending",
    );
  app.aadhaarOtp = null;
  state.otp = null;
  const scenario = app.panMasked?.endsWith("W")
    ? "failed"
    : app.panMasked?.endsWith("X")
      ? "cancelled"
      : "success";
  const base = hosted("wallet", hostedOrigin);
  if (body?.returnUrl) {
    state.hostedReturnUrls ??= {};
    state.hostedReturnUrls[base.attemptId] = body.returnUrl;
  }
  app.wallet = { ...base, status: "pending", identity: null };
  await saveAttempt(tx, state, "wallet", app.wallet, scenario);
}

type Bank = NonNullable<App["bankCheck"]>;
function bankResult(base: Bank, scenario: PartnerScenario): Bank {
  if (scenario === "failed") {
    return {
      ...base,
      status: "failed",
      returnedName: null,
      nameMatch: null,
      score: null,
      mismatchAcceptedAt: null,
      failureCode: "BANK_DECLINED",
    };
  }
  return {
    ...base,
    status: "success",
    returnedName:
      scenario === "mismatch"
        ? sameName(base.holderName, alternateName)
          ? fictionalName
          : alternateName
        : base.holderName,
    nameMatch: scenario === "mismatch" ? "mismatch" : "match",
    score: scenario === "mismatch" ? 45 : 100,
    mismatchAcceptedAt: null,
    failureCode: null,
  };
}

export async function startBank(
  tx: Tx,
  state: State,
  body: z.infer<typeof onboardingBankStartSchema>,
) {
  allowCorrection(state, "section", "bank");
  if (state.app.bankCheck?.status === "pending")
    throw conflict("SIM_ONBOARDING_PENNY_DROP_PENDING", "Penny drop is still pending");
  try {
    lookupIfsc(body.ifsc);
  } catch {
    throw invalid("SIM_ONBOARDING_BANK_IFSC_DIRECTORY_MISS", "Unknown IFSC");
  }
  invalidateSigning(state);
  const last = body.accountNumber.at(-1);
  const scenario = last === "3" ? "failed" : last === "4" || last === "5" ? "mismatch" : "success";
  const pending = last === "2" || last === "3" || last === "5";
  const base: Bank = {
    attemptId: randomUUID(),
    ...(body.accountType ? { accountType: body.accountType } : {}),
    accountMasked: mask(body.accountNumber),
    ifsc: body.ifsc,
    holderName: body.holderName,
    status: "pending",
    returnedName: null,
    nameMatch: null,
    score: null,
    mismatchAcceptedAt: null,
    failureCode: null,
  };
  state.bankAccount = body.accountNumber;
  state.app.bankCheck = pending ? base : bankResult(base, scenario);
  markCorrected(state, "bank");
  await saveAttempt(tx, state, "bankCheck", state.app.bankCheck, scenario);
}

export async function acceptBankMismatch(
  tx: Tx,
  state: State,
  { attemptId }: z.infer<typeof onboardingBankConsentSchema>,
) {
  allowCorrection(state, "section", "bank");
  const check = state.app.bankCheck;
  if (check?.attemptId !== attemptId || check.nameMatch !== "mismatch" || check.mismatchAcceptedAt)
    throw conflict(
      "SIM_ONBOARDING_BANK_MISMATCH_REQUIRED",
      "Consent requires the current unaccepted bank name mismatch",
    );
  check.mismatchAcceptedAt = nowIso();
  await tx`update onboarding_attempts set result=${tx.json(check)} where attempt_id=${attemptId}`;
}

export async function startEsign(
  tx: Tx,
  state: State,
  body?: Pick<z.infer<typeof onboardingEsignStartSchema>, "returnUrl">,
  hostedOrigin: string = onboardingHostedOrigin,
) {
  const { app } = state;
  if (hasInheritedAgreement(app))
    throw conflict(
      "SIM_ONBOARDING_ESIGN_AGREEMENT_INHERITED",
      "A signed agreement is already on file",
    );
  if (!app.agreementConsent || !app.agreement)
    throw conflict("SIM_ONBOARDING_ESIGN_AGREEMENT_MISSING", "Generate an agreement before eSign");
  if (app.esign?.status === "pending" || app.esign?.status === "success")
    throw conflict(
      "SIM_ONBOARDING_ESIGN_IN_PROGRESS_OR_COMPLETE",
      "The current agreement is still signing or already signed",
    );
  const failedBefore =
    await tx`select 1 from onboarding_attempts where application_id=${app.applicationId}
    and kind='esign' limit 1`;
  const scenario = failedBefore.length
    ? "success"
    : app.mobile.endsWith("8")
      ? "cancelled"
      : app.mobile.endsWith("7")
        ? "failed"
        : "success";
  const base = hosted("esign", hostedOrigin);
  if (body?.returnUrl) {
    state.hostedReturnUrls ??= {};
    state.hostedReturnUrls[base.attemptId] = body.returnUrl;
  }
  app.esign = { ...base, status: "pending", signedDocument: null };
  await saveAttempt(tx, state, "esign", app.esign, scenario);
}

export async function storePdf(tx: Tx, applicationId: string, title: string) {
  const bytes = samplePdf(title);
  const file = {
    documentId: newDocumentId(),
    contentType: "application/pdf" as const,
    filename: "agreement.pdf",
    sizeBytes: bytes.length,
    contentBase64: bytes.toString("base64"),
    sha256: sha(bytes),
  };
  await saveFile(tx, applicationId, file);
  return file;
}

async function resolveAttempt(
  tx: Tx,
  state: State,
  kind: AttemptKind,
  result: Attempt,
  scenario: PartnerScenario,
) {
  const { app } = state;
  switch (kind) {
    case "bankCheck": {
      const final = bankResult(result as Bank, scenario);
      app.bankCheck = final;
      return final;
    }
    case "wallet": {
      const base = result as NonNullable<App["wallet"]>;
      if (scenario === "success") {
        app.aadhaar = identity("XXXXXXXX0124");
        markCorrected(state, "aadhaar");
        app.wallet = { ...base, status: "success", failureCode: null, identity: app.aadhaar };
      } else {
        app.wallet =
          scenario === "cancelled"
            ? { ...base, status: "cancelled", identity: null, failureCode: "CANCELLED" }
            : { ...base, status: "failed", identity: null, failureCode: "WALLET_DECLINED" };
      }
      return app.wallet;
    }
    case "esign": {
      const base = result as NonNullable<App["esign"]>;
      if (scenario === "success") {
        const file = await storePdf(
          tx,
          app.applicationId,
          `Fictional signed agreement ${app.agreement!.documentId}`,
        );
        const signedDocument = {
          documentId: file.documentId,
          contentType: file.contentType,
          sizeBytes: file.sizeBytes,
          sha256: file.sha256,
          label: "Signed agreement",
          uploadedAt: nowIso(),
          type: "signed_agreement" as const,
          reviewStatus: "uploaded" as const,
          reasonCode: null,
        } satisfies OnboardingDocument;
        app.documents.push(signedDocument);
        app.esign = { ...base, status: "success", failureCode: null, signedDocument };
      } else {
        app.esign =
          scenario === "cancelled"
            ? { ...base, status: "cancelled", signedDocument: null, failureCode: "CANCELLED" }
            : { ...base, status: "failed", signedDocument: null, failureCode: "ESIGN_FAILED" };
      }
      return app.esign;
    }
  }
}

export async function readHostedOnboardingAttempt(
  sql: Sql,
  kind: "wallet" | "esign",
  attemptId: string,
) {
  const [row] = await sql<{ application_id: string; scenario: PartnerScenario; result: Attempt }[]>`
    select application_id, scenario, result from onboarding_attempts
    where attempt_id=${attemptId} and kind=${kind}`;
  if (!row)
    throw new ApplicationError(404, "ONBOARDING_NOT_FOUND", "Partner attempt not found", {
      reason: "SIM_HOSTED_ATTEMPT_READ_MISSING",
    });
  const [appRow] = await sql<{ state: State }[]>`
    select state from onboarding_applications where application_id=${row.application_id}`;
  const returnUrl = appRow?.state.hostedReturnUrls?.[attemptId] ?? null;
  return { status: row.result.status, scenario: row.scenario, returnUrl };
}

export async function completeHostedOnboardingAttempt(
  sql: Sql,
  kind: "wallet" | "esign",
  attemptId: string,
  outcome: "success" | "cancelled" | "failed",
) {
  return sql.begin(async (tx) => {
    const [row] = await tx<{ application_id: string; result: Attempt }[]>`
      select application_id, result from onboarding_attempts
      where attempt_id=${attemptId} and kind=${kind}`;
    if (!row)
      throw new ApplicationError(404, "ONBOARDING_NOT_FOUND", "Partner attempt not found", {
        reason: "SIM_HOSTED_ATTEMPT_COMPLETION_MISSING",
      });
    const state = await lockApplication(tx, row.application_id);
    const returnUrl = state.hostedReturnUrls?.[attemptId] ?? null;
    if (row.result.status !== "pending") {
      return { status: row.result.status, returnUrl };
    }
    const result = await resolveAttempt(tx, state, kind, row.result, outcome);
    state.app.version += 1;
    await saveApplication(tx, state);
    await tx`update onboarding_attempts set result=${tx.json(result)} where attempt_id=${attemptId}`;
    return { status: result.status, returnUrl };
  });
}

export async function pollAttempt(
  sql: Sql,
  applicationId: string,
  attemptId: string,
  kind: AttemptKind,
) {
  const { result } = await sql.begin(async (tx) => {
    const state = await lockApplication(tx, applicationId);
    const [row] = await tx<{ ready_at: Date; scenario: PartnerScenario; result: Attempt }[]>`
      select ready_at, scenario, result from onboarding_attempts
      where attempt_id=${attemptId} and application_id=${applicationId} and kind=${kind}`;
    if (!row)
      throw new ApplicationError(404, "ONBOARDING_NOT_FOUND", "Partner attempt not found", {
        reason: "SIM_ONBOARDING_ATTEMPT_POLL_MISSING",
      });
    if (row.result.status !== "pending" || row.ready_at.getTime() > Date.now())
      return { result: row.result };
    const result = await resolveAttempt(tx, state, kind, row.result, row.scenario);
    state.app.version += 1;
    await saveApplication(tx, state);
    await tx`update onboarding_attempts set result=${tx.json(result)} where attempt_id=${attemptId}`;
    return { result };
  });
  return result;
}
