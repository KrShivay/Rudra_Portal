import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import type { AgentKycRecord, KycDocumentFile, KycReviewDocument } from "../contract/kyc.js";
import {
  hasInheritedAgreement,
  type OnboardingApplication,
  type OnboardingDocumentType,
} from "../contract/onboarding.js";
import type { OnboardingOperationId } from "../contract/onboarding-operations.js";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;
export type Draft = OnboardingApplication;
export type Captured = AgentKycRecord["captured"];
export type State = {
  app: Draft;
  pan: string | null;
  bankAccount: string | null;
  otp: { sends: number; attempts: number; rejected: boolean } | null;
  agreementSourceReviewId?: string | null; // Absent on drafts created before agreement reuse.
  hostedReturnUrls?: Record<string, string>;
  baselineCaptured: Captured;
};

export const nowIso = () => new Date().toISOString();
export const sha = (input: string | Buffer) => createHash("sha256").update(input).digest("hex");
export const mask = (value: string) => "X".repeat(value.length - 4) + value.slice(-4);
const maskGstin = (value: string) => value.slice(0, 2) + "XXXXXX" + value.slice(8);

export function maskCapturedGstins(captured: Captured): Captured {
  return captured.map((section) => ({
    ...section,
    fields: section.fields.map((field) =>
      field.key === "gstin" ? { ...field, value: maskGstin(field.value), masked: true } : field,
    ),
  }));
}

function applicationResponse(app: Draft): OnboardingApplication {
  const { business } = app.sections;
  const { gstinCheck } = app;
  return {
    ...app,
    documents: app.documents.map((doc) => ({
      ...doc,
      reviewStatus: doc.reviewStatus ?? "uploaded",
      reasonCode: doc.reasonCode ?? null,
    })),
    sections: {
      ...app.sections,
      ...(business?.gstin && { business: { ...business, gstin: maskGstin(business.gstin) } }),
    },
    gstinCheck: gstinCheck && { ...gstinCheck, gstin: maskGstin(gstinCheck.gstin) },
  };
}

export const invalid = (reason: string, message: string) =>
  new ApplicationError(422, "VALIDATION_ERROR", message, { reason });
export const conflict = (reason: string, message: string) =>
  new ApplicationError(409, "ONBOARDING_STATE_CONFLICT", message, { reason });
const missing = () =>
  new ApplicationError(404, "ONBOARDING_NOT_FOUND", "Application not found", {
    reason: "SIM_ONBOARDING_APPLICATION_MISSING",
  });

export function reviewDocument(
  { documentId, label, contentType, sizeBytes, uploadedAt }: KycReviewDocument,
  type: OnboardingDocumentType,
  file?: KycDocumentFile,
) {
  if (!file) throw missingFile("SIM_ONBOARDING_IMPORTED_REVIEW_DOCUMENT_FILE_MISSING");
  const sha256 = sha(Buffer.from(file.contentBase64, "base64"));
  return {
    documentId,
    label,
    contentType,
    sizeBytes,
    uploadedAt,
    type,
    sha256,
    reviewStatus: "accepted" as const,
    reasonCode: null,
  };
}

export async function inheritRekycAgreement(sql: Sql | Tx, state: State) {
  const { app } = state;
  const { sourceReviewId } = app;
  if (
    !sourceReviewId ||
    app.status !== "draft" ||
    app.esign ||
    state.agreementSourceReviewId !== undefined
  )
    return;

  state.agreementSourceReviewId = null;
  const agreement = app.documents.find(({ type }) => type === "signed_agreement");
  const agreementId = agreement?.documentId ?? null;
  if (agreement && app.agreementConsent) return;
  const replaceAgreement = app.corrections.some(
    ({ kind, key }) => kind === "document" && key === "signed_agreement",
  );
  const [saved] = await sql<
    {
      review_id: string;
      document: KycReviewDocument;
      file: KycDocumentFile;
      consent: Draft["agreementConsent"];
    }[]
  >`
    with candidates as (
      select r.review_id, r.submitted_at, d.document, r.files -> (d.document->>'documentId') as file,
        nullif(a.state->'app'->'agreementConsent', 'null'::jsonb) as consent
      from kyc_reviews r
      left join onboarding_applications a on r.review_id=a.state->'app'->>'reviewId'
        and r.agent_id=a.agent_id
      cross join lateral jsonb_array_elements(r.documents) as d(document)
      where r.agent_id=${app.agentId} and d.document->>'type'='signed_agreement'
        and d.document->>'status'='approved' and r.files ? (d.document->>'documentId')
        and (${agreementId}::text is null or d.document->>'documentId'=${agreementId})
        and (
          (r.review_id=${sourceReviewId} and not ${replaceAgreement} and ${!agreement})
          or (r.status='approved' and a.application_id is not null and r.review_id<>${sourceReviewId}
            and not exists (
              select 1 from kyc_reviews source
              cross join lateral jsonb_array_elements(source.documents) as rejected(document)
              where source.review_id=${sourceReviewId} and rejected.document->>'status'<>'approved'
                and rejected.document->>'documentId'=d.document->>'documentId'
            ))
        )
    )
    select c.review_id, c.document, c.file,
      coalesce(c.consent, (
        select prior.consent from candidates prior
        where prior.document->>'documentId'=c.document->>'documentId' and prior.consent is not null
        order by prior.submitted_at desc, prior.review_id desc limit 1
      )) as consent
    from candidates c
    order by (c.review_id=${sourceReviewId}) desc,
      c.submitted_at desc, c.review_id desc, c.document->>'documentId' limit 1`;
  if (!saved) return;
  if (!agreement) {
    app.documents.push(reviewDocument(saved.document, "signed_agreement", saved.file));
    if (saved.review_id !== sourceReviewId) state.agreementSourceReviewId = saved.review_id;
  }
  app.agreement = null;
  app.agreementConsent = saved.consent;
}

export async function lockApplication(tx: Tx, id: string) {
  const [row] = await tx<{ state: State }[]>`
    select state from onboarding_applications where application_id=${id} for update`;
  if (!row) throw missing();
  await inheritRekycAgreement(tx, row.state);
  return row.state;
}

export async function saveApplication(tx: Tx, state: State) {
  await tx`update onboarding_applications set state=${tx.json(state)}
    where application_id=${state.app.applicationId}`;
}

export async function getApplication(sql: Sql, id: string) {
  const [row] = await sql<
    {
      state: State;
      review_status: Draft["reviewStatus"];
      review_documents: KycReviewDocument[] | null;
    }[]
  >`
    select a.state, r.status as review_status, r.documents as review_documents from onboarding_applications a
    left join kyc_reviews r on r.review_id=a.state->'app'->>'reviewId'
    where a.application_id=${id}`;
  if (!row) throw missing();
  await inheritRekycAgreement(sql, row.state);
  const reviewDocs = new Map((row.review_documents ?? []).map((doc) => [doc.documentId, doc]));
  const documents = row.state.app.documents.map((doc) => {
    const reviewed = reviewDocs.get(doc.documentId);
    if (!reviewed) return doc;
    const reviewStatus: Draft["documents"][number]["reviewStatus"] =
      reviewed.status === "approved"
        ? "accepted"
        : reviewed.status === "rejected"
          ? "rejected"
          : "uploaded";
    return {
      ...doc,
      reviewStatus,
      reasonCode: reviewed.status === "rejected" ? reviewed.reasonCode : null,
    };
  });
  return applicationResponse({
    ...row.state.app,
    documents,
    reviewStatus: row.review_status,
  });
}

interface WriteKey {
  clientRef: string;
}
// Older stored error receipts predate reason identifiers.
type Receipt =
  { app: Draft } | { error: { status: number; code: string; detail: string; reason?: string } };

async function write(
  sql: Sql,
  action: OnboardingOperationId,
  id: string | null,
  body: WriteKey,
  key: unknown,
  requestId: unknown,
  perform: (tx: Tx) => Promise<{ applicationId: string; receipt: Receipt }>,
) {
  if (typeof requestId !== "string" || !requestId.trim())
    throw invalid("SIM_ONBOARDING_WRITE_REQUEST_ID_MISSING", "X-Request-ID is required");
  if (key !== body.clientRef)
    throw invalid(
      "SIM_ONBOARDING_WRITE_IDEMPOTENCY_KEY_MISMATCH",
      "Idempotency key must match clientRef",
    );
  const ref = body.clientRef.toLowerCase();
  const fingerprintBody = Object.fromEntries(
    Object.entries(body).filter(([field]) => field !== "captureContext"),
  );
  // The receipt holds the response only. Aadhaar and OTP are never persisted in plaintext.
  const hash = sha(JSON.stringify([action, id, fingerprintBody]));
  const { receipt, replayed } = await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`onboarding:${ref}`}, 0))`;
    const [saved] = await tx<{ request_hash: string; receipt: Receipt }[]>`
      select request_hash, receipt from onboarding_writes where client_ref=${ref}`;
    if (saved) {
      if (saved.request_hash !== hash)
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was reused", {
          reason: "SIM_ONBOARDING_WRITE_REPLAY_MISMATCH",
        });
      return { receipt: saved.receipt, replayed: true };
    }
    const result = await perform(tx);
    await tx`insert into onboarding_writes (client_ref, application_id, request_hash, receipt)
      values (${ref}, ${result.applicationId}, ${hash}, ${tx.json(result.receipt)})`;
    return { ...result, replayed: false };
  });
  if ("error" in receipt) {
    const { status, code, detail, reason } = receipt.error;
    throw new ApplicationError(status, code, detail, { reason });
  }
  return { app: applicationResponse(receipt.app), replayed };
}

export interface WriteContext {
  key: unknown;
  requestId: unknown;
}

export function createApplication(
  sql: Sql,
  action: "createOnboardingApplication" | "createRekycApplication",
  body: WriteKey,
  { key, requestId }: WriteContext,
  makeState: (tx: Tx) => State | Promise<State>,
) {
  return write(sql, action, null, body, key, requestId, async (tx) => {
    const state = await makeState(tx);
    const { app } = state;
    const rows = await tx`insert into onboarding_applications
      (application_id, agent_id, mobile, source_review_id, state)
      values (${app.applicationId}, ${app.agentId}, ${app.mobile}, ${app.sourceReviewId}, ${tx.json(state)})
      on conflict do nothing returning application_id`;
    if (!rows.length)
      throw conflict(
        "SIM_ONBOARDING_APPLICATION_EXISTS",
        "An application already exists for this applicant or review",
      );
    return { applicationId: app.applicationId, receipt: { app: applicationResponse(app) } };
  });
}

export async function changeApplication(
  sql: Sql,
  action: OnboardingOperationId,
  id: string,
  body: WriteKey & { expectedVersion: number },
  { key, requestId }: WriteContext,
  mutate: (tx: Tx, state: State) => void | ApplicationError | Promise<void | ApplicationError>,
) {
  const { app } = await write(sql, action, id, body, key, requestId, async (tx) => {
    const state = await lockApplication(tx, id);
    if (state.app.status !== "draft")
      throw conflict("SIM_ONBOARDING_APPLICATION_SUBMITTED", "Application is already submitted");
    if (state.app.version !== body.expectedVersion)
      throw new ApplicationError(
        409,
        "ONBOARDING_VERSION_MISMATCH",
        "Application version has changed",
        { reason: "SIM_ONBOARDING_WRITE_VERSION_CHANGED" },
      );
    const error = await mutate(tx, state);
    if (!error) state.app.version += 1;
    await saveApplication(tx, state);
    const receipt: Receipt = error
      ? {
          error: {
            status: error.status,
            code: error.code,
            detail: error.message,
            ...(error.reason ? { reason: error.reason } : {}),
          },
        }
      : { app: applicationResponse(state.app) };
    return { applicationId: id, receipt };
  });
  return app;
}

export const newDocumentId = () => `d_${randomUUID()}`;

export async function saveFile(tx: Tx, applicationId: string, file: KycDocumentFile) {
  await tx`insert into onboarding_files (document_id, application_id, file)
    values (${file.documentId}, ${applicationId}, ${tx.json(file)})`;
}

export async function findFile(sql: Sql | Tx, documentId: string) {
  const [row] = await sql<{ file: KycDocumentFile }[]>`
    select file from onboarding_files where document_id=${documentId}`;
  return row?.file;
}

export const missingFile = (reason: string) =>
  new ApplicationError(404, "KYC_DOCUMENT_NOT_FOUND", "Document not found", { reason });

export async function resetOnboarding(tx: Tx, agentIds?: string[]) {
  if (!agentIds) await tx`delete from onboarding_applications`;
  else
    await tx`delete from onboarding_applications where agent_id=any(${tx.array(agentIds)}::uuid[])`;
}

export function allowCorrection({ app }: State, kind: "section" | "document", key: string) {
  if (app.sourceReviewId && !app.corrections.some((item) => item.kind === kind && item.key === key))
    throw conflict(
      "SIM_REKYC_CORRECTION_NOT_LISTED",
      "Only listed corrections may be changed on a re-KYC application",
    );
}

export function markCorrected({ app }: State, key: Draft["correctedSections"][number]) {
  if (app.sourceReviewId && !app.correctedSections.includes(key)) app.correctedSections.push(key);
}

export function invalidateSigning(state: State) {
  const { app } = state;
  if (hasInheritedAgreement(app)) return;
  if (app.esign?.status === "pending")
    throw conflict("SIM_ONBOARDING_SIGNING_ACTIVE", "Wait for the active signing session");
  app.agreementConsent = null;
  app.agreement = null;
  app.esign = null;
  app.documents = app.documents.filter((doc) => doc.type !== "signed_agreement");
}
