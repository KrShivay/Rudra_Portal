import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  kycReviewDocumentSchema,
  type KycDocumentFile,
  type KycReviewDecision,
  type KycReviewDocument,
} from "../contract/kyc.js";
import {
  hasInheritedAgreement,
  onboardingDocumentTypeSchema,
  type OnboardingDocumentType,
  type onboardingCreateRekycSchema,
  type onboardingCreateSchema,
  type onboardingRegisterDocumentSchema,
  type onboardingSubmitSchema,
  type onboardingUpdateSectionSchema,
} from "../contract/onboarding.js";
import { verifiedKycDocumentBytes } from "../kyc-document.js";
import { fictionalName, lookupPincode, sameName, storePdf } from "./onboarding-checks.js";
import { simulatorSubAgentStates } from "./subagents.js";
import { computeKycReviewChanges, lockKycReviewCreation, reasonExists } from "./kyc-review.js";
import {
  allowCorrection,
  conflict,
  findFile,
  getApplication,
  inheritRekycAgreement,
  invalid,
  invalidateSigning,
  markCorrected,
  mask,
  maskCapturedGstins,
  missingFile,
  newDocumentId,
  nowIso,
  reviewDocument,
  saveFile,
  sha,
  type Captured,
  type Draft,
  type Sql,
  type State,
  type Tx,
} from "./onboarding-store.js";

const documentLabels: Record<OnboardingDocumentType, string> = {
  pan_card: "PAN card",
  aadhaar_front: "Aadhaar card (front)",
  aadhaar_back: "Aadhaar card (back)",
  aadhaar_photo: "Aadhaar photo",
  business_proof: "Business proof",
  business_goods_photo: "Business goods photo",
  shop_photo: "Shop photo",
  selfie_with_store: "Selfie with store",
  employee_photo_with_owner: "Employee photo with business owner",
  bank_proof: "Cheque or passbook",
  signed_agreement: "Signed agreement",
};

function draft(
  fields: Pick<
    Draft,
    "agentId" | "mobile" | "panMasked" | "agentType" | "locale" | "assistedByRef"
  >,
): Draft {
  return {
    ...fields,
    assistedByRef: fields.assistedByRef ?? null,
    applicationId: randomUUID(),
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
}

export function newApplication({
  mobile,
  pan,
  agentType,
  locale,
  assistedByRef,
}: z.infer<typeof onboardingCreateSchema>): State {
  return {
    app: draft({
      agentId: randomUUID(),
      mobile,
      panMasked: mask(pan),
      agentType,
      locale,
      assistedByRef: assistedByRef ?? null,
    }),
    pan,
    bankAccount: null,
    otp: null,
    baselineCaptured: [],
  };
}

interface ReviewSnapshot {
  decision?: KycReviewDecision | null;
  agent_id: string;
  agent_mobile: string;
  agent_pan: string | null;
  status: string;
  captured: Captured;
  documents: KycReviewDocument[];
  files: Record<string, KycDocumentFile>;
}

export async function newRekyc(
  tx: Tx,
  { sourceReviewId, corrections, assistedByRef }: z.infer<typeof onboardingCreateRekycSchema>,
): Promise<State> {
  for (const correction of corrections)
    if (!(await reasonExists(tx, correction.reasonCode)))
      throw invalid("SIM_ONBOARDING_REVIEW_REASON_UNKNOWN", "Unknown KYC review reason code");
  const [source] = await tx<
    ReviewSnapshot[]
  >`select agent_id, agent_mobile, agent_pan, status, captured, documents, files
    from kyc_reviews where review_id=${sourceReviewId} for update`;
  if (!source)
    throw new ApplicationError(404, "KYC_REVIEW_NOT_FOUND", "Source KYC review not found", {
      reason: "SIM_REKYC_SOURCE_REVIEW_MISSING",
    });
  await lockKycReviewCreation(tx, source.agent_id);
  const [latest] = await tx<{ review_id: string }[]>`select review_id from kyc_reviews
    where agent_id=${source.agent_id} order by submitted_at desc, review_id desc limit 1`;
  if (source.status === "pending")
    throw conflict("SIM_REKYC_SOURCE_PENDING", "Use the agent's latest final KYC review");
  if (latest?.review_id !== sourceReviewId)
    throw conflict("SIM_REKYC_SOURCE_SUPERSEDED", "Use the agent's latest final KYC review");

  const [previous] = await tx<{ state: State }[]>`select state from onboarding_applications
    where agent_id=${source.agent_id} and state->'app'->>'reviewId'=${sourceReviewId}`;
  const previousApp = previous?.state.app;
  const masked = source.captured
    .find((item) => item.key === "pan")
    ?.fields.find((item) => item.key === "number")?.value;
  const app = draft({
    agentId: source.agent_id,
    mobile: source.agent_mobile,
    panMasked:
      previousApp?.panMasked ?? (masked && /^X{6}[0-9]{3}[A-Z]$/.test(masked) ? masked : null),
    agentType: previousApp?.agentType ?? "agent",
    locale: previousApp?.locale ?? "en",
    assistedByRef: assistedByRef ?? previousApp?.assistedByRef ?? null,
  });
  app.sourceReviewId = sourceReviewId;
  app.corrections = corrections;
  app.sections = previousApp?.sections ?? {};
  app.panCheck = previousApp?.panCheck ?? null;
  app.aadhaar = previousApp?.aadhaar ?? null;
  app.bankCheck = previousApp?.bankCheck ?? null;
  app.gstinCheck = previousApp?.gstinCheck ?? null;
  const target = (kind: "document" | "section", key: string) =>
    corrections.some((item) => item.kind === kind && item.key === key);
  if (target("section", "pan")) app.panCheck = null;
  if (target("section", "aadhaar")) app.aadhaar = null;
  if (target("section", "bank")) app.bankCheck = null;
  if (target("section", "business")) app.gstinCheck = null;

  for (const doc of source.documents) {
    const type = onboardingDocumentTypeSchema.safeParse(doc.type);
    if (!type.success) continue;
    if (target("document", type.data)) continue;
    if (doc.status !== "approved")
      throw invalid(
        "SIM_ONBOARDING_CORRECTION_REJECTED_DOCUMENTS_OMITTED",
        "Include every rejected document among the corrections",
      );
    app.documents.push(reviewDocument(doc, type.data, source.files[doc.documentId]));
  }

  const agreement = app.documents.find(({ type }) => type === "signed_agreement");
  if (
    agreement &&
    previousApp?.documents.some(({ documentId }) => documentId === agreement.documentId)
  )
    app.agreementConsent = previousApp.agreementConsent;
  const state: State = {
    app,
    pan: previous?.state.pan ?? source.agent_pan ?? null,
    bankAccount: app.bankCheck ? (previous?.state.bankAccount ?? null) : null,
    otp: null,
    baselineCaptured: source.captured,
  };
  await inheritRekycAgreement(tx, state);
  return state;
}

const officialStateNames = new Set<string>(simulatorSubAgentStates.items.map((item) => item.name));
const manualRegionPattern = /^[A-Za-z][A-Za-z .'\-()]{1,79}$/;

export function updateSection(state: State, body: z.infer<typeof onboardingUpdateSectionSchema>) {
  const { app } = state;
  allowCorrection(state, "section", body.section);
  if (body.section === "personal" && body.data.dob > nowIso().slice(0, 10))
    throw invalid("SIM_ONBOARDING_BIRTH_DATE_IN_FUTURE", "Date of birth cannot be in the future");
  if (body.section === "address") {
    const entryMode = body.data.entryMode ?? "lookup";
    const { pincode, district, state: region, tehsil } = body.data;
    if (entryMode === "manual") {
      if (!officialStateNames.has(region)) {
        throw invalid(
          "SIM_ONBOARDING_ADDRESS_STATE_UNKNOWN",
          "State must be a valid Indian state or union territory",
        );
      }
      if (!manualRegionPattern.test(district) || !manualRegionPattern.test(tehsil)) {
        throw invalid(
          "SIM_ONBOARDING_ADDRESS_DISTRICT_OR_TEHSIL_FORMAT_INVALID",
          "District and tehsil must be 2 to 80 characters using letters, spaces, and . - ' ( )",
        );
      }
    } else {
      const postal = lookupPincode(pincode);
      if (
        district !== postal.district ||
        region !== postal.state ||
        !postal.tehsils.includes(tehsil)
      )
        throw invalid(
          "SIM_ONBOARDING_ADDRESS_PINCODE_HIERARCHY_MISMATCH",
          "State, district and tehsil must match the pincode directory",
        );
    }
  }
  invalidateSigning(state);
  switch (body.section) {
    case "personal":
      app.sections.personal = body.data;
      break;
    case "address":
      app.sections.address = { ...body.data, entryMode: body.data.entryMode ?? "lookup" };
      break;
    case "declarations":
      app.sections.declarations = body.data;
      break;
    case "business":
      app.sections.business = body.data;
      if (app.gstinCheck?.gstin !== body.data.gstin) app.gstinCheck = null;
      break;
  }
  markCorrected(state, body.section);
}

export async function registerDocument(
  tx: Tx,
  state: State,
  body: z.infer<typeof onboardingRegisterDocumentSchema>,
) {
  const { app } = state;
  allowCorrection(state, "document", body.type);
  if (
    [
      "shop_photo",
      "selfie_with_store",
      "aadhaar_front",
      "aadhaar_back",
      "aadhaar_photo",
      "business_goods_photo",
      "employee_photo_with_owner",
    ].includes(body.type) &&
    !body.contentType.startsWith("image/")
  )
    throw invalid("SIM_ONBOARDING_DOCUMENT_IMAGE_REQUIRED", "This document type requires an image");
  const { contentType, sizeBytes, contentBase64 } = body;
  const file = {
    documentId: newDocumentId(),
    filename: body.type,
    contentType,
    sizeBytes,
    contentBase64,
  };
  const bytes = verifiedKycDocumentBytes(file);
  if (!bytes || bytes.toString("base64") !== contentBase64 || sha(bytes) !== body.sha256)
    throw invalid(
      "SIM_ONBOARDING_DOCUMENT_FILE_INTEGRITY_CHECK_FAILED",
      "Document encoding, signature, size or sha256 does not match",
    );
  invalidateSigning(state);
  await saveFile(tx, app.applicationId, file);
  app.documents = app.documents.filter((doc) => doc.type !== body.type);
  app.documents.push({
    documentId: file.documentId,
    label: documentLabels[body.type],
    type: body.type,
    ...(body.subtype ? { subtype: body.subtype } : {}),
    contentType,
    sizeBytes,
    uploadedAt: nowIso(),
    sha256: body.sha256,
    reviewStatus: "uploaded",
    reasonCode: null,
  });
  if (body.type === "bank_proof") app.bankOcr = null;
}

export function checkGstin(state: State) {
  allowCorrection(state, "section", "business");
  const gstin = state.app.sections.business?.gstin;
  if (!gstin)
    throw invalid(
      "SIM_ONBOARDING_BUSINESS_GSTIN_MISSING",
      "Save an optional GSTIN in the business section first",
    );
  state.app.gstinCheck = {
    gstin,
    status: gstin.endsWith("0") ? "inactive" : "active",
    legalName: "Fictional Retail Services",
  };
}

export function bankOcr(state: State, documentId: string) {
  if (
    state.app.sourceReviewId &&
    !state.app.corrections.some(({ key }) => key === "bank" || key === "bank_proof")
  )
    throw conflict("SIM_REKYC_BANK_OCR_NOT_REQUESTED", "Bank OCR requires a bank correction");
  const doc = state.app.documents.find(
    (item) => item.documentId === documentId && item.type === "bank_proof",
  );
  if (!doc) throw missingFile("SIM_ONBOARDING_DOCUMENT_ID_NOT_IN_APPLICATION");
  state.app.bankOcr = doc.sha256.endsWith("f")
    ? { documentId, status: "failed", fields: null }
    : {
        documentId,
        status: "success",
        fields: {
          accountNumber: "120000004561",
          ifsc: "FICT0000001",
          holderName: fictionalName,
        },
      };
}

function readiness(state: State) {
  const { app } = state;
  const docs = new Set(app.documents.map(({ type }) => type));
  const required: string[] = [];
  if (app.sourceReviewId) {
    for (const { kind, key } of app.corrections) {
      if (kind === "section" && !app.correctedSections.includes(key))
        required.push(`section:${key}`);
      if (kind === "document" && key !== "signed_agreement" && !docs.has(key))
        required.push(`document:${key}`);
    }
  } else {
    for (const key of ["personal", "address", "declarations", "business"] as const)
      if (!app.sections[key]) required.push(`section:${key}`);
    const documentTypes: OnboardingDocumentType[] = [
      "pan_card",
      "shop_photo",
      "selfie_with_store",
      "bank_proof",
    ];
    if (app.agentType === "distributor") documentTypes.push("business_proof");
    if (docs.has("aadhaar_front") || docs.has("aadhaar_back"))
      documentTypes.push("aadhaar_front", "aadhaar_back");
    for (const type of documentTypes) if (!docs.has(type)) required.push(`document:${type}`);
  }
  const checkRequired = (key: string) =>
    !app.sourceReviewId ||
    app.corrections.some((item) => item.kind === "section" && item.key === key);
  const check = app.panCheck;
  const acceptedName =
    check?.nameMatch === "match" ? check.submittedName : check?.declaration?.name;
  if (checkRequired("pan") && (check?.status !== "active" || !acceptedName))
    required.push("pan_check");
  if (acceptedName && app.sections.personal && !sameName(app.sections.personal.name, acceptedName))
    required.push("pan_name");
  if (checkRequired("aadhaar") && !app.aadhaar) required.push("aadhaar");
  if (
    checkRequired("bank") &&
    (app.bankCheck?.status !== "success" ||
      (app.bankCheck.nameMatch === "mismatch" && !app.bankCheck.mismatchAcceptedAt))
  )
    required.push("bank_check");
  return required;
}

const incomplete = (reason: string, required: string[]) =>
  new ApplicationError(422, "ONBOARDING_INCOMPLETE", "Complete the required onboarding steps", {
    reason,
    required,
  });

export function consentAgreement(state: State, termsVersion: string) {
  const required = readiness(state);
  if (required.length) throw incomplete("SIM_ONBOARDING_CONSENT_REQUIREMENTS_MISSING", required);
  if (hasInheritedAgreement(state.app))
    throw conflict(
      "SIM_ONBOARDING_CONSENT_AGREEMENT_INHERITED",
      "A signed agreement is already on file",
    );
  invalidateSigning(state);
  state.app.agreementConsent = { termsVersion, acceptedAt: nowIso() };
}

export async function generateAgreement(tx: Tx, state: State) {
  const { app } = state;
  if (hasInheritedAgreement(app))
    throw conflict(
      "SIM_ONBOARDING_GENERATE_AGREEMENT_INHERITED",
      "A signed agreement is already on file",
    );
  if (!app.agreementConsent)
    throw conflict("SIM_ONBOARDING_AGREEMENT_CONSENT_MISSING", "Accept the agreement terms first");
  if (app.agreement)
    throw conflict(
      "SIM_ONBOARDING_AGREEMENT_EXISTS",
      "An agreement already exists for this consent",
    );
  const { documentId, sizeBytes, sha256 } = await storePdf(
    tx,
    app.applicationId,
    `Fictional onboarding agreement ${app.applicationId}`,
  );
  app.agreement = { documentId, sizeBytes, sha256 };
}

export async function getAgreement(sql: Sql, applicationId: string, documentId: string) {
  const { agreement } = await getApplication(sql, applicationId);
  if (agreement?.documentId !== documentId)
    throw missingFile("SIM_ONBOARDING_AGREEMENT_DOCUMENT_ID_MISMATCH");
  const file = await findFile(sql, documentId);
  if (!file) throw missingFile("SIM_ONBOARDING_AGREEMENT_FILE_MISSING");
  return file;
}

const fieldLabels: Record<string, string> = {
  dob: "Date of birth",
  city: "City / Village",
  areaType: "Area type",
  accountType: "Account type",
  politicallyExposed: "Politically exposed person",
  selfDeclared: "Self-declaration",
  gstin: "GSTIN",
  ifsc: "IFSC",
};

function section(
  key: string,
  title: string,
  fields: Record<string, string | boolean>,
  masked: string[] = [],
) {
  return {
    key,
    title,
    fields: Object.entries(fields).map(([name, value]) => ({
      key: name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
      label:
        fieldLabels[name] ??
        name[0]!.toUpperCase() +
          name.slice(1).replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`),
      value: String(value),
      masked: masked.includes(name),
    })),
  };
}

function capture({ app, baselineCaptured }: State): Captured {
  const sections = new Map(baselineCaptured.map((item) => [item.key, item]));
  const { personal, address, business, declarations } = app.sections;
  if (personal)
    sections.set(
      "personal",
      section("personal", "Personal", { ...personal, mobile: mask(app.mobile) }, ["mobile"]),
    );
  if (address) {
    sections.set(
      "address",
      section("address", "Address", {
        ...address,
        entryMode: address.entryMode ?? "lookup",
      }),
    );
  }
  if (business)
    sections.set(
      "business",
      section("business", "Business", {
        ...business,
        agentType: app.agentType,
        ...(app.gstinCheck
          ? { gstinStatus: app.gstinCheck.status, legalName: app.gstinCheck.legalName }
          : {}),
      }),
    );
  if (declarations)
    sections.set("declarations", section("declarations", "Declarations", declarations));
  if (app.panMasked)
    sections.set(
      "pan",
      section(
        "pan",
        "PAN",
        {
          number: app.panMasked,
          ...(app.panCheck ? { name: app.panCheck.name, nameMatch: app.panCheck.nameMatch } : {}),
          ...(app.panCheck?.declaration ? { declaredName: app.panCheck.declaration.name } : {}),
        },
        ["number"],
      ),
    );
  if (app.aadhaar)
    sections.set(
      "aadhaar",
      section(
        "aadhaar",
        "Aadhaar",
        {
          number: app.aadhaar.aadhaarMasked,
          name: app.aadhaar.name,
          dob: app.aadhaar.dob,
        },
        ["number"],
      ),
    );
  if (app.bankCheck?.status === "success")
    sections.set(
      "bank",
      section(
        "bank",
        "Bank",
        {
          ...(app.bankCheck.accountType ? { accountType: app.bankCheck.accountType } : {}),
          accountNumber: app.bankCheck.accountMasked,
          ifsc: app.bankCheck.ifsc,
          holderName: app.bankCheck.holderName,
          returnedName: app.bankCheck.returnedName,
          nameMatch: app.bankCheck.nameMatch,
          ...(app.bankCheck.mismatchAcceptedAt
            ? { mismatchAcceptedAt: app.bankCheck.mismatchAcceptedAt }
            : {}),
        },
        ["accountNumber"],
      ),
    );
  return maskCapturedGstins([...sections.values()]);
}

export async function submit(
  tx: Tx,
  state: State,
  { captureContext }: z.infer<typeof onboardingSubmitSchema>,
) {
  const { app } = state;
  const required = readiness(state);
  if (!hasInheritedAgreement(app)) {
    if (!app.agreementConsent) required.push("agreement_consent");
    if (
      app.esign?.status !== "success" ||
      !app.documents.some((doc) => doc.type === "signed_agreement")
    )
      required.push("signed_agreement");
  }
  if (required.length) throw incomplete("SIM_ONBOARDING_SUBMIT_REQUIREMENTS_MISSING", required);

  const documents: KycReviewDocument[] = [];
  const files: Record<string, KycDocumentFile> = {};
  const [source] = app.sourceReviewId
    ? await tx<
        ReviewSnapshot[]
      >`select agent_pan, captured, documents, files, decision from kyc_reviews where review_id=${app.sourceReviewId}`
    : [];
  for (const doc of app.documents) {
    const [prior] =
      doc.type === "signed_agreement" && state.agreementSourceReviewId
        ? await tx<
            { file: KycDocumentFile | null }[]
          >`select files -> ${doc.documentId}::text as file
          from kyc_reviews where review_id=${state.agreementSourceReviewId} and agent_id=${app.agentId}`
        : [];
    const file =
      source?.files[doc.documentId] ?? prior?.file ?? (await findFile(tx, doc.documentId));
    if (!file) throw missingFile("SIM_ONBOARDING_SUBMIT_APPLICATION_DOCUMENT_FILE_MISSING");
    // KYC reads recognise the original bytes and preserve the document's opaque id.
    documents.push(kycReviewDocumentSchema.parse({ ...doc, status: "pending", reasonCode: null }));
    files[doc.documentId] = file;
  }
  for (const doc of source?.documents ?? []) {
    if (doc.status !== "approved" || onboardingDocumentTypeSchema.safeParse(doc.type).success)
      continue;
    documents.push({ ...doc, status: "pending", reasonCode: null });
    const file = source?.files[doc.documentId];
    if (!file) throw missingFile("SIM_ONBOARDING_SUBMIT_INHERITED_DOCUMENT_FILE_MISSING");
    files[doc.documentId] = file;
  }
  const reviewId = `kr_${randomUUID()}`;
  const agentName =
    app.sections.personal?.name ??
    state.baselineCaptured
      .find(({ key }) => key === "personal")
      ?.fields.find(({ key }) => key === "name")?.value ??
    fictionalName;
  await lockKycReviewCreation(tx, app.agentId);
  const agentPan = (state.pan ?? source?.agent_pan)?.trim().toUpperCase() ?? null;
  const nextCaptured = capture(state);
  const changes =
    app.sourceReviewId && source
      ? computeKycReviewChanges(
          app.sourceReviewId,
          source,
          { captured: nextCaptured, documents, files },
          app.correctedSections,
        )
      : null;
  // Allocate the timestamp under the same lock as the latest-review check.
  // A transaction timestamp can predate another writer that finished while we waited.
  const rows = await tx`insert into kyc_reviews
    (review_id, agent_id, agent_mobile, agent_pan, agent_name, submitted_at, captured, documents, files, capture_context, assisted_by_ref, changes)
    values (${reviewId}, ${app.agentId}, ${app.mobile}, ${agentPan}, ${agentName},
      greatest(clock_timestamp(), (select max(submitted_at) + interval '1 millisecond'
        from kyc_reviews where agent_id=${app.agentId})),
      ${tx.json(nextCaptured)}, ${tx.json(documents)}, ${tx.json(files)}, ${captureContext ? tx.json(captureContext) : null},
      ${app.assistedByRef ?? null}, ${changes ? tx.json(changes) : null})
    on conflict do nothing returning review_id`;
  if (!rows.length)
    throw conflict(
      "SIM_ONBOARDING_REVIEW_ALREADY_PENDING",
      "The agent already has a pending KYC review",
    );
  app.reviewId = reviewId;
  app.reviewStatus = "pending";
  app.status = "submitted";
}
