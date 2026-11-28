import type { z } from "zod";
import type { KycReviewDetail } from "../../core/contract/kyc.js";
import {
  hasInheritedAgreement,
  onboardingDocumentTypeSchema,
  onboardingHostedOrigin,
  type OnboardingApplication,
} from "../../core/contract/onboarding.js";
import type { Config } from "../../platform/config.js";
import { ApplicationError } from "../../platform/errors.js";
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

export function hostedUrl(
  config: Pick<Config, "DEPLOY_ENV" | "ONBOARDING_REDIRECT_ORIGINS">,
  url: string,
) {
  const parsed = URL.parse(url);
  // An empty list means HTTPS-only in production and the fixture origin elsewhere.
  const origins = config.ONBOARDING_REDIRECT_ORIGINS?.length
    ? config.ONBOARDING_REDIRECT_ORIGINS
    : config.DEPLOY_ENV === "production"
      ? undefined
      : [onboardingHostedOrigin];
  if (
    !parsed ||
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    (origins && !origins.includes(parsed.origin))
  )
    throw new ApplicationError(
      502,
      "ONBOARDING_REDIRECT_FORBIDDEN",
      "Hosted session origin is unavailable",
    );
  return url;
}

export const stepUnavailable = () =>
  new ApplicationError(
    409,
    "ONBOARDING_STEP_UNAVAILABLE",
    "This step is unavailable for the application",
  );
export const incomplete = (step: Step) =>
  new ApplicationError(422, "ONBOARDING_INCOMPLETE", "Complete the required onboarding steps", {
    required: [step],
  });

const requires = (app: OnboardingApplication, kind: Correction["kind"], key: string) =>
  app.corrections.some((item) => item.kind === kind && item.key === key);

export function flow(app: OnboardingApplication, email: string | null) {
  const hasDocument = (type: string) => app.documents.some((doc) => doc.type === type);
  const rekyc = !!app.sourceReviewId;
  const verifiedPersonal = !!app.sections.personal && app.sections.personal.email === email;
  const acceptedName = panName(app);
  const nameMatches =
    !acceptedName ||
    !app.sections.personal ||
    nameKey(app.sections.personal.name) === nameKey(acceptedName);
  const requiredDocumentTypes: Upload[] = rekyc
    ? app.corrections.flatMap((item) =>
        item.kind === "document" && item.key !== "signed_agreement" ? [item.key] : [],
      )
    : ["pan_card", "shop_photo", "selfie_with_store", "bank_proof"];
  if (!rekyc && app.agentType === "distributor") requiredDocumentTypes.push("business_proof");
  if (!rekyc && (hasDocument("aadhaar_front") || hasDocument("aadhaar_back")))
    requiredDocumentTypes.push("aadhaar_front", "aadhaar_back");

  const aadhaarDone = !!app.aadhaar;
  const personalDone = verifiedPersonal && nameMatches;
  const evidenceReady = requiredDocumentTypes
    .filter((type) => type !== "bank_proof")
    .every(hasDocument);
  const bankDone = bankVerified(app) && hasDocument("bank_proof");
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
    : !!email &&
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

  const canReachPersonal = !!email && !!acceptedName;
  const canReachAddress = canReachPersonal && personalDone && aadhaarDone;
  const canReachBusiness = canReachAddress && !!app.sections.address && !!app.sections.declarations;
  const canReachDocuments = canReachBusiness && !!app.sections.business;
  const canReachBank = canReachDocuments && evidenceReady;
  const mayEdit = (key: string, reached: boolean) =>
    rekyc ? requires(app, "section", key) : reached;
  const editableSections = sections.filter((key) => {
    if (key === "personal") return !!email && mayEdit(key, canReachPersonal);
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
          "shop_photo",
          "selfie_with_store",
          "aadhaar_front",
          "aadhaar_back",
        ]
      : [];
  if (!rekyc && canReachBank) allowedDocumentTypes.push("bank_proof");
  const completedSteps: Step[] = [];
  const available = app.status === "draft";
  let currentStep: Step;
  if (!available) currentStep = "submitted";
  else if (rekyc && !readyForReview) currentStep = "corrections";
  else if (!rekyc && !email) currentStep = "email";
  else if (!rekyc && !acceptedName)
    currentStep = app.panCheck?.nameMatch === "mismatch" ? "pan_declaration" : "pan";
  else if (!rekyc && !personalDone) currentStep = "personal";
  else if (!rekyc && !aadhaarDone) currentStep = "aadhaar";
  else if (!rekyc && !app.sections.address) currentStep = "address";
  else if (!rekyc && !app.sections.declarations) currentStep = "declarations";
  else if (!rekyc && !app.sections.business) currentStep = "business";
  else if (!rekyc && !evidenceReady) currentStep = "documents";
  else if (!rekyc && !bankDone)
    currentStep =
      app.bankCheck?.nameMatch === "mismatch" && !app.bankCheck.mismatchAcceptedAt
        ? "bank_mismatch"
        : "bank";
  else if (!consented) currentStep = "review";
  else if (!readyToSubmit) currentStep = "esign";
  else currentStep = "submit";

  const mark = (step: Step, done: unknown) => {
    if (done) completedSteps.push(step);
  };
  if (rekyc) mark("corrections", correctionDone);
  else {
    mark("email", email);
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
    canVerifyEmail: !rekyc || requires(app, "section", "personal"),
    canCheckPan: mayEdit("pan", !!email),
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

export function applicationView(app: OnboardingApplication, email: string | null, config: Config) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- agentId must not reach the applicant
  const { agentId: _agentId, mobile, ...application } = app;
  const state = flow(app, email);
  const support = supportFromConfig(config);
  return {
    ...application,
    wallet: app.wallet && { ...app.wallet, redirectUrl: hostedUrl(config, app.wallet.redirectUrl) },
    esign: app.esign && { ...app.esign, redirectUrl: hostedUrl(config, app.esign.redirectUrl) },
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

export function applicationStatus(
  app: OnboardingApplication,
  signInReady = false,
  decision?: KycReviewDetail["decisionHistory"][number],
  support?: { phone?: string; email?: string },
) {
  const { applicationId, reviewId, reviewStatus, status } = app;
  const docById = new Map(app.documents.map((doc) => [doc.documentId, doc]));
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
                    ...(decision.field ? { field: decision.field } : {}),
                    ...(decision.reasonCode === "OTHER" && decision.remark
                      ? { remark: decision.remark }
                      : {}),
                  },
                ]
              : []),
            ...decision.documents.flatMap((doc) =>
              doc.outcome === "rejected"
                ? [
                    {
                      code: doc.reasonCode,
                      documentId: doc.documentId,
                      ...(docById.get(doc.documentId)?.type
                        ? { documentType: docById.get(doc.documentId)!.type }
                        : {}),
                      ...(doc.field ? { field: doc.field } : {}),
                      ...(doc.reasonCode === "OTHER" && decision.remark
                        ? { remark: decision.remark }
                        : {}),
                    },
                  ]
                : [],
            ),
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

export function correctionsFromReview(review: KycReviewDetail): Correction[] {
  const corrections = new Map<string, Correction>();
  const decision = review.decisionHistory[0];
  const add = (candidate: object) => {
    const parsed = correctionSchema.safeParse(candidate);
    if (!parsed.success) throw stepUnavailable();
    const { kind, key } = parsed.data;
    corrections.set(`${kind}:${key}`, parsed.data);
  };
  for (const document of review.documents) {
    if (document.status !== "rejected") continue;
    const remark =
      document.reasonCode === "OTHER" && decision?.remark ? decision.remark : undefined;
    add({
      kind: "document",
      key: document.type,
      reasonCode: document.reasonCode,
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
        ...(remark ? { remark } : {}),
      });
    } else if (document.reasonCode === "KYC_DOCUMENT_MISMATCH" && mismatchSections[type]) {
      add({
        kind: "section",
        key: mismatchSections[type],
        reasonCode: document.reasonCode,
        ...(remark ? { remark } : {}),
      });
    }
  }
  if (decision?.outcome === "rejected" && decision.field) {
    const fieldSection = decision.field.split(".")[0];
    if (fieldSection && allCorrectionSections.has(fieldSection)) {
      const reasonCode = decision.reasonCode ?? "INFORMATION_MISMATCH";
      add({
        kind: "section",
        key: fieldSection,
        field: decision.field,
        reasonCode,
        ...(reasonCode === "OTHER" && decision.remark ? { remark: decision.remark } : {}),
      });
    }
  }
  if (!corrections.size && decision?.reasonCode === "INFORMATION_MISMATCH") {
    const captured = review.captured.filter(({ key }) =>
      sections.some((section) => section === key),
    );
    if (captured.length === 1)
      add({ kind: "section", key: captured[0]!.key, reasonCode: "INFORMATION_MISMATCH" });
  }
  if (!corrections.size && decision?.reasonCode === "OTHER") {
    const captured = review.captured.filter(({ key }) =>
      sections.some((section) => section === key),
    );
    if (captured.length === 1)
      add({
        kind: "section",
        key: captured[0]!.key,
        reasonCode: "OTHER",
        remark: decision.remark,
      });
  }
  if (!corrections.size || corrections.size > 15) throw stepUnavailable();
  return [...corrections.values()];
}
