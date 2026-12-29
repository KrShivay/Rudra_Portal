import type { z } from "zod";
import type { KycReviewDetail } from "../../core/contract/kyc.js";
import {
  hasInheritedAgreement,
  onboardingDocumentTypeSchema,
  type OnboardingApplication,
} from "../../core/contract/onboarding.js";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
import type { OnboardingConfig } from "./config-schema.js";
import { defaultOnboardingConfig } from "./default-config.js";
import {
  correctionSchema,
  type sectionParams,
  type stepSchema,
  type uploadType,
} from "./schemas.js";

type Step = z.infer<typeof stepSchema>;
type Section = z.infer<typeof sectionParams>["section"];
type Upload = z.infer<typeof uploadType>;
type Correction = z.infer<typeof correctionSchema>;

const sections: Section[] = ["personal", "address", "declarations", "business"];
const contact = (email: string) => {
  const [name, domain] = email.split("@");
  return `${name?.slice(0, 1)}***@${domain}`;
};
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const panName = (app: OnboardingApplication) =>
  app.panCheck?.status === "active"
    ? app.panCheck.nameMatch === "match"
      ? app.panCheck.submittedName
      : app.panCheck.declaration?.name
    : undefined;
const bankVerified = (app: OnboardingApplication) =>
  app.bankCheck?.status === "success" &&
  (app.bankCheck.nameMatch === "match" || !!app.bankCheck.mismatchAcceptedAt);

export type OnboardingHostedProviderId = "aadhaarWallet" | "esign";
const onboardingReturnFallbackOrigin = "https://portal.example.test";

export function hostedUrl(
  config: Pick<Config, "DEPLOY_ENV" | "HOSTED_PROVIDERS">,
  url: string,
  providerId: OnboardingHostedProviderId = "aadhaarWallet",
) {
  const parsed = URL.parse(url);
  const origins = config.HOSTED_PROVIDERS[providerId].allowedOrigins;
  if (
    !parsed ||
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    !origins.includes(parsed.origin)
  )
    throw new ApplicationError(
      502,
      "ONBOARDING_REDIRECT_FORBIDDEN",
      "Hosted session origin is unavailable",
      { reason: "ONBOARDING_HOSTED_SESSION_ORIGIN_MISSING" },
    );
  return url;
}

function expectedReturnOrigin(config: Pick<Config, "DEPLOY_ENV" | "PORTAL_ORIGIN">): string {
  if (config.PORTAL_ORIGIN.startsWith("https://")) return config.PORTAL_ORIGIN;
  if (config.DEPLOY_ENV === "production") {
    throw new ApplicationError(500, "CONFIG_INVALID", "HTTPS PORTAL_ORIGIN is required", {
      reason: "ONBOARDING_PORTAL_ORIGIN_REQUIRES_HTTPS",
    });
  }
  return onboardingReturnFallbackOrigin;
}

export function validateHostedReturnUrl(
  config: Pick<Config, "DEPLOY_ENV" | "PORTAL_ORIGIN" | "HOSTED_PROVIDERS">,
  providerId: OnboardingHostedProviderId,
  candidateUrl: string,
): string {
  const expectedOrigin = expectedReturnOrigin(config);
  const expectedPath = config.HOSTED_PROVIDERS[providerId].returnPath;
  const parsed = URL.parse(candidateUrl);
  if (
    !parsed ||
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.hash ||
    parsed.origin !== expectedOrigin ||
    parsed.pathname !== expectedPath
  ) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "Hosted return URL does not match the configured BFF return origin",
      { reason: "ONBOARDING_HOSTED_RETURN_ORIGIN_MISMATCH" },
    );
  }
  return parsed.href;
}

export function hostedReturnUrl(
  config: Pick<Config, "DEPLOY_ENV" | "PORTAL_ORIGIN" | "HOSTED_PROVIDERS">,
  providerId: OnboardingHostedProviderId,
): string {
  const origin = expectedReturnOrigin(config);
  const path = config.HOSTED_PROVIDERS[providerId].returnPath;
  return validateHostedReturnUrl(config, providerId, new URL(path, origin).href);
}

export function hostedAttemptView<T extends { redirectUrl: string; openInBrowser?: boolean }>(
  config: Pick<Config, "DEPLOY_ENV" | "PORTAL_ORIGIN" | "HOSTED_PROVIDERS">,
  providerId: OnboardingHostedProviderId,
  attempt: T,
) {
  const provider = config.HOSTED_PROVIDERS[providerId];
  return {
    ...attempt,
    redirectUrl: hostedUrl(config, attempt.redirectUrl, providerId),
    openInBrowser: Boolean(attempt.openInBrowser) || provider.openInBrowser,
    allowedOrigins: [...provider.allowedOrigins],
    returnUrl: hostedReturnUrl(config, providerId),
  };
}

export const stepUnavailable = (reason: string) =>
  new ApplicationError(
    409,
    "ONBOARDING_STEP_UNAVAILABLE",
    "This step is unavailable for the application",
    { reason },
  );
export const incomplete = (reason: string, step: Step) =>
  new ApplicationError(422, "ONBOARDING_INCOMPLETE", "Complete the required onboarding steps", {
    reason,
    required: [step],
  });

const requires = (app: OnboardingApplication, kind: Correction["kind"], key: string) =>
  app.corrections.some((item) => item.kind === kind && item.key === key);

export function isOnboardingStepActive(
  onboardingConfig: OnboardingConfig,
  stepId: Step,
  agentType: OnboardingApplication["agentType"],
): boolean {
  const entry = onboardingConfig.steps.find((item) => item.id === stepId);
  if (!entry || !entry.enabled) return false;
  if (entry.when?.agentType && !entry.when.agentType.includes(agentType)) return false;
  return true;
}

export function flow(
  app: OnboardingApplication,
  email: string | null,
  onboardingConfig: OnboardingConfig = defaultOnboardingConfig,
) {
  const stepActive = (stepId: Step) =>
    isOnboardingStepActive(onboardingConfig, stepId, app.agentType);
  const emailActive = stepActive("email");
  const hasDocument = (type: string) => app.documents.some((doc) => doc.type === type);
  const rekyc = !!app.sourceReviewId;
  const verifiedPersonal =
    !!app.sections.personal && (!emailActive || app.sections.personal.email === email);
  const acceptedName = panName(app);
  const nameMatches =
    !acceptedName ||
    !app.sections.personal ||
    nameKey(app.sections.personal.name) === nameKey(acceptedName);
  const configuredRequired: Upload[] =
    onboardingConfig.documents?.requiredByAgentType?.[app.agentType] ??
    (app.agentType === "distributor"
      ? ["pan_card", "business_proof", "shop_photo", "selfie_with_store", "bank_proof"]
      : ["pan_card", "shop_photo", "selfie_with_store", "bank_proof"]);
  const requiredDocumentTypes: Upload[] = rekyc
    ? app.corrections.flatMap((item) =>
        item.kind === "document" && item.key !== "signed_agreement" ? [item.key] : [],
      )
    : [...configuredRequired];
  if (!rekyc && (hasDocument("aadhaar_front") || hasDocument("aadhaar_back"))) {
    for (const aadhaarDoc of ["aadhaar_front", "aadhaar_back"] as const) {
      if (!requiredDocumentTypes.includes(aadhaarDoc)) requiredDocumentTypes.push(aadhaarDoc);
    }
  }

  const aadhaarDone = !!app.aadhaar;
  const personalDone = verifiedPersonal && nameMatches;
  const evidenceReady = requiredDocumentTypes
    .filter((type) => type !== "bank_proof")
    .every(hasDocument);
  const bankDone =
    bankVerified(app) &&
    (!requiredDocumentTypes.includes("bank_proof") || hasDocument("bank_proof"));
  const correctionDone = app.corrections.every(({ kind, key }) => {
    if (kind === "document") return key === "signed_agreement" || hasDocument(key);
    if (!app.correctedSections.includes(key)) return false;
    if (key === "personal") return personalDone;
    if (key === "pan") return !!acceptedName && nameMatches;
    if (key === "aadhaar") return aadhaarDone;
    if (key === "bank") return bankVerified(app);
    return true;
  });
  const readyForReview = rekyc
    ? correctionDone && nameMatches
    : (!emailActive || !!email) &&
      !!acceptedName &&
      personalDone &&
      aadhaarDone &&
      !!app.sections.address &&
      !!app.sections.declarations &&
      !!app.sections.business &&
      evidenceReady &&
      bankDone;
  const inheritedAgreement = hasInheritedAgreement(app);
  const consented = inheritedAgreement || !!app.agreementConsent;
  const signed =
    inheritedAgreement || (app.esign?.status === "success" && hasDocument("signed_agreement"));
  const readyToSubmit = readyForReview && consented && signed;

  const canReachPersonal = (!emailActive || !!email) && !!acceptedName;
  const canReachAddress = canReachPersonal && personalDone && aadhaarDone;
  const canReachBusiness = canReachAddress && !!app.sections.address && !!app.sections.declarations;
  const canReachDocuments = canReachBusiness && !!app.sections.business;
  const canReachBank = canReachDocuments && evidenceReady;
  const mayEdit = (key: string, reached: boolean) =>
    rekyc ? requires(app, "section", key) : reached;
  const editableSections = sections.filter((key) => {
    if (key === "personal") return (!emailActive || !!email) && mayEdit(key, canReachPersonal);
    if (key === "address") return mayEdit(key, canReachAddress);
    if (key === "declarations") return mayEdit(key, canReachAddress && !!app.sections.address);
    return mayEdit(key, canReachBusiness);
  });
  const allowedDocumentTypes: Upload[] = rekyc
    ? requiredDocumentTypes
    : canReachDocuments
      ? [
          "pan_card",
          "business_proof",
          "business_goods_photo",
          "shop_photo",
          "selfie_with_store",
          "employee_photo_with_owner",
          "aadhaar_front",
          "aadhaar_back",
          "aadhaar_photo",
        ]
      : [];
  if (!rekyc && canReachBank) allowedDocumentTypes.push("bank_proof");
  const completedSteps: Step[] = [];
  const available = app.status === "draft";
  let currentStep: Step = "submit";
  if (!available) currentStep = "submitted";
  else if (rekyc && !readyForReview) currentStep = "corrections";
  else if (rekyc) {
    if (!consented) currentStep = "review";
    else if (!readyToSubmit) currentStep = "esign";
    else currentStep = "submit";
  } else {
    for (const stepCfg of onboardingConfig.steps) {
      if (!stepCfg.enabled) continue;
      if (stepCfg.when?.agentType && !stepCfg.when.agentType.includes(app.agentType)) continue;
      if (stepCfg.id === "email" && !email) {
        currentStep = "email";
        break;
      }
      if (stepCfg.id === "pan" && !acceptedName) {
        currentStep = app.panCheck?.nameMatch === "mismatch" ? "pan_declaration" : "pan";
        break;
      }
      if (stepCfg.id === "personal" && !personalDone) {
        currentStep = "personal";
        break;
      }
      if (stepCfg.id === "aadhaar" && !aadhaarDone) {
        currentStep = "aadhaar";
        break;
      }
      if (stepCfg.id === "address" && !app.sections.address) {
        currentStep = "address";
        break;
      }
      if (stepCfg.id === "declarations" && !app.sections.declarations) {
        currentStep = "declarations";
        break;
      }
      if (stepCfg.id === "business" && !app.sections.business) {
        currentStep = "business";
        break;
      }
      if (stepCfg.id === "documents" && !evidenceReady) {
        currentStep = "documents";
        break;
      }
      if (stepCfg.id === "bank" && !bankDone) {
        currentStep =
          app.bankCheck?.nameMatch === "mismatch" && !app.bankCheck.mismatchAcceptedAt
            ? "bank_mismatch"
            : "bank";
        break;
      }
      if (stepCfg.id === "review" && !consented) {
        currentStep = "review";
        break;
      }
      if (stepCfg.id === "esign" && !readyToSubmit) {
        currentStep = "esign";
        break;
      }
      if (stepCfg.id === "submit") {
        currentStep = "submit";
        break;
      }
    }
  }

  const mark = (step: Step, done: unknown) => {
    if (done) completedSteps.push(step);
  };
  if (rekyc) mark("corrections", correctionDone);
  else {
    if (emailActive) mark("email", email);
    mark("pan", app.panCheck?.status === "active");
    mark("pan_declaration", app.panCheck?.declaration);
    mark("personal", personalDone);
    mark("aadhaar", aadhaarDone);
    mark("address", app.sections.address);
    mark("declarations", app.sections.declarations);
    mark("business", app.sections.business);
    mark("documents", evidenceReady);
    mark("bank", bankDone);
    mark("bank_mismatch", app.bankCheck?.mismatchAcceptedAt);
  }
  mark("review", readyForReview && consented);
  mark("esign", signed);
  mark("submit", !available);
  return {
    currentStep,
    completedSteps,
    allowedNextSteps: available ? [currentStep] : [],
    editableSections: available ? editableSections : [],
    allowedDocumentTypes: available ? allowedDocumentTypes : [],
    requiredDocumentTypes,
    emailVerified: !!email,
    canVerifyEmail: emailActive && (!rekyc || requires(app, "section", "personal")),
    canCheckPan: mayEdit("pan", !emailActive || !!email),
    canCheckAadhaar: mayEdit("aadhaar", canReachPersonal && personalDone),
    canCheckGstin: mayEdit("business", canReachBusiness) && !!app.sections.business?.gstin,
    canCheckBank: mayEdit("bank", canReachBank),
    canRunOcr: rekyc
      ? requires(app, "section", "bank") || requires(app, "document", "bank_proof")
      : canReachBank,
    readyForReview,
    readyToSubmit,
    inheritedAgreement,
  };
}

export function supportFromConfig(
  config: Pick<Config, "ONBOARDING_SUPPORT_PHONE" | "ONBOARDING_SUPPORT_EMAIL">,
) {
  const phone = config.ONBOARDING_SUPPORT_PHONE?.trim() || undefined;
  const email = config.ONBOARDING_SUPPORT_EMAIL?.trim() || undefined;
  if (!phone && !email) return undefined;
  return { ...(phone ? { phone } : {}), ...(email ? { email } : {}) };
}

export function applicationView(
  app: OnboardingApplication,
  email: string | null,
  config: Config,
  onboardingConfig: OnboardingConfig = defaultOnboardingConfig,
) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- agentId and assistedByRef must not reach the applicant
  const { agentId: _agentId, assistedByRef: _assistedByRef, mobile, ...application } = app;
  const state = flow(app, email, onboardingConfig);
  const support = supportFromConfig(config);
  return {
    ...application,
    wallet: app.wallet && hostedAttemptView(config, "aadhaarWallet", app.wallet),
    esign: app.esign && hostedAttemptView(config, "esign", app.esign),
    mobileMasked: `XXXXXX${mobile.slice(-4)}`,
    sections: app.sections.personal
      ? {
          ...app.sections,
          personal: { ...app.sections.personal, email: contact(app.sections.personal.email) },
        }
      : app.sections,
    currentStep: state.currentStep,
    completedSteps: state.completedSteps,
    allowedNextSteps: state.allowedNextSteps,
    editableSections: state.editableSections,
    allowedDocumentTypes: state.allowedDocumentTypes,
    requiredDocumentTypes: state.requiredDocumentTypes,
    emailVerified: state.emailVerified,
    readyToSubmit: state.readyToSubmit,
    ...(support ? { support } : {}),
  };
}

const pickReasonLabel = (
  label: { en: string; hi: string } | null | undefined,
  lang: "en" | "hi" = "en",
) => (label ? (lang === "hi" ? label.hi : label.en) || label.en : undefined);

export function applicationStatus(
  app: OnboardingApplication,
  signInReady = false,
  decision?: KycReviewDetail["decisionHistory"][number],
  support?: { phone?: string; email?: string },
  lang: "en" | "hi" = "en",
) {
  const { applicationId, reviewId, reviewStatus, status } = app;
  const docById = new Map(app.documents.map((doc) => [doc.documentId, doc]));
  const caseReasonLabel = pickReasonLabel(decision?.reasonLabel, lang);
  return {
    applicationId,
    reviewId,
    status: reviewStatus === "approved" || reviewStatus === "rejected" ? reviewStatus : status,
    signInReady: reviewStatus === "approved" && !app.sourceReviewId && signInReady,
    rejectionReasons:
      reviewStatus === "rejected" && decision?.outcome === "rejected"
        ? [
            ...(decision.reasonCode
              ? [
                  {
                    code: decision.reasonCode,
                    ...(caseReasonLabel ? { reasonLabel: caseReasonLabel } : {}),
                    ...(decision.field ? { field: decision.field } : {}),
                    ...(decision.reasonCode === "OTHER" && decision.remark
                      ? { remark: decision.remark }
                      : {}),
                  },
                ]
              : []),
            ...decision.documents.flatMap((doc) => {
              if (doc.outcome !== "rejected") return [];
              const reasonLabel = pickReasonLabel(doc.reasonLabel, lang);
              const remark =
                doc.remark ??
                (doc.reasonCode === "OTHER" && decision.remark ? decision.remark : undefined);
              return [
                {
                  code: doc.reasonCode,
                  ...(reasonLabel ? { reasonLabel } : {}),
                  documentId: doc.documentId,
                  ...(docById.get(doc.documentId)?.type
                    ? { documentType: docById.get(doc.documentId)!.type }
                    : {}),
                  ...(doc.field ? { field: doc.field } : {}),
                  ...(remark ? { remark } : {}),
                },
              ];
            }),
          ]
        : [],
    ...(support ? { support } : {}),
  };
}

const mismatchSections: Partial<
  Record<z.infer<typeof onboardingDocumentTypeSchema>, Correction["key"]>
> = {
  pan_card: "pan",
  aadhaar_front: "aadhaar",
  aadhaar_back: "aadhaar",
  bank_proof: "bank",
  business_proof: "business",
};
const allCorrectionSections = new Set<string>([
  "personal",
  "address",
  "declarations",
  "business",
  "pan",
  "aadhaar",
  "bank",
]);

export function correctionsFromReview(
  review: KycReviewDetail,
  lang: "en" | "hi" = "en",
): Correction[] {
  const corrections = new Map<string, Correction>();
  const decision = review.decisionHistory[0];
  const add = (candidate: object) => {
    const parsed = correctionSchema.safeParse(candidate);
    if (!parsed.success) throw stepUnavailable("ONBOARDING_CORRECTION_FIELD_INVALID");
    const { kind, key } = parsed.data;
    corrections.set(`${kind}:${key}`, parsed.data);
  };
  for (const document of review.documents) {
    if (document.status !== "rejected") continue;
    const remark =
      document.remark ??
      (document.reasonCode === "OTHER" && decision?.remark ? decision.remark : undefined);
    const reasonLabel = pickReasonLabel(document.reasonLabel, lang);
    add({
      kind: "document",
      key: document.type,
      reasonCode: document.reasonCode,
      ...(reasonLabel ? { reasonLabel } : {}),
      ...(document.field ? { field: document.field } : {}),
      ...(remark ? { remark } : {}),
    });
    const type = onboardingDocumentTypeSchema.parse(document.type);
    const fieldSection = document.field?.split(".")[0];
    if (fieldSection && allCorrectionSections.has(fieldSection)) {
      add({
        kind: "section",
        key: fieldSection,
        field: document.field,
        reasonCode: document.reasonCode,
        ...(reasonLabel ? { reasonLabel } : {}),
        ...(remark ? { remark } : {}),
      });
    } else if (document.reasonCode === "KYC_DOCUMENT_MISMATCH" && mismatchSections[type]) {
      add({
        kind: "section",
        key: mismatchSections[type],
        reasonCode: document.reasonCode,
        ...(reasonLabel ? { reasonLabel } : {}),
        ...(remark ? { remark } : {}),
      });
    }
  }
  if (decision?.outcome === "rejected" && decision.field) {
    const fieldSection = decision.field.split(".")[0];
    if (fieldSection && allCorrectionSections.has(fieldSection)) {
      const reasonCode = decision.reasonCode ?? "INFORMATION_MISMATCH";
      const reasonLabel = pickReasonLabel(decision.reasonLabel, lang);
      add({
        kind: "section",
        key: fieldSection,
        field: decision.field,
        reasonCode,
        ...(reasonLabel ? { reasonLabel } : {}),
        ...(reasonCode === "OTHER" && decision.remark ? { remark: decision.remark } : {}),
      });
    }
  }
  if (!corrections.size && decision?.outcome === "rejected" && decision.reasonCode) {
    const captured = review.captured.filter(({ key }) =>
      sections.some((section) => section === key),
    );
    if (captured.length === 1) {
      const reasonLabel = pickReasonLabel(decision.reasonLabel, lang);
      add({
        kind: "section",
        key: captured[0]!.key,
        reasonCode: decision.reasonCode,
        ...(reasonLabel ? { reasonLabel } : {}),
        ...(decision.reasonCode === "OTHER" && decision.remark ? { remark: decision.remark } : {}),
      });
    }
  }
  if (!corrections.size || corrections.size > 15)
    throw stepUnavailable("ONBOARDING_CORRECTION_COUNT_INVALID");
  return [...corrections.values()];
}
