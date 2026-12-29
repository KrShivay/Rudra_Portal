import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  agentKycRecordSchema,
  agentLookupSchema,
  correctionFieldSchema,
  kycCorrectionResultSchema,
  kycDocumentFileSchema,
  kycReviewChangesSchema,
  kycReviewDetailSchema,
  kycReviewDocumentSchema,
  kycReviewParamsSchema,
  kycReviewReasonItemSchema,
  kycReviewReasonsSchema,
  kycReviewSummarySchema,
  panSchema,
  type AgentKycRecord,
  type AgentLookup,
  type AgentLookupRequest,
  type ClassifyKycReviewDocument,
  type CreateKycReviewReason,
  type DecideKycReview,
  type CorrectKycProfile,
  type KycDocumentFile,
  type KycReasonLabel,
  type KycReviewChanges,
  type KycReviewClassification,
  type KycReviewDecision,
  type KycReviewDecided,
  type KycReviewDocument,
  type KycReviewDocumentChange,
  type KycReviewReasonItem,
  type KycReviewReasonStateWrite,
  type KycReviewReasonsQuery,
  type KycReviewsQuery,
  type UpdateKycReviewReason,
} from "../contract/kyc.js";
import type { CaptureContext } from "../contract/capture-context.js";
import type { ChangesQuery } from "../contract/schemas.js";
import { verifiedKycDocumentBytes } from "../kyc-document.js";
import { encodeCursor } from "./helpers.js";
import { getAgentKycDocument, getAgentKycRecord } from "./kyc-record.js";
import { maskCapturedGstins } from "./onboarding-store.js";

type Sql = postgres.Sql;
type Tx = postgres.TransactionSql;
type WriteInput = ClassifyKycReviewDocument | DecideKycReview;

const cursorSchema = z.tuple([z.iso.datetime(), kycReviewParamsSchema.shape.reviewId]);
const dayMs = 86_400_000;

interface ReasonRow {
  code: string;
  label_en: string;
  label_hi: string;
  status: "active" | "retired";
  scope: "document" | "case" | "both";
  version: number;
}

const formatReasonItem = (row: ReasonRow): KycReviewReasonItem =>
  kycReviewReasonItemSchema.parse({
    code: row.code,
    label: row.label_en,
    labelEn: row.label_en,
    labelHi: row.label_hi,
    status: row.status,
    scope: row.scope,
    version: row.version,
  });

const reasonLabelOf = (row: Pick<ReasonRow, "label_en" | "label_hi">): KycReasonLabel => ({
  en: row.label_en,
  hi: row.label_hi,
});

export async function listKycReviewReasons(sql: Sql, query?: KycReviewReasonsQuery) {
  const includeRetired = query?.includeRetired === "true";
  const rows = await sql<ReasonRow[]>`
    select code, label_en, label_hi, status, scope, version
    from kyc_review_reasons
    ${includeRetired ? sql`` : sql`where status = 'active'`}
    order by created_at asc, code asc`;
  return kycReviewReasonsSchema.parse({ items: rows.map(formatReasonItem) });
}

export async function reasonExists(tx: Sql | Tx, code: string) {
  const [row] = await tx`select 1 from kyc_review_reasons where code=${code}`;
  return Boolean(row);
}

async function requireActiveReason(
  tx: Sql | Tx,
  code: string,
  targetScope: "document" | "case" | "both",
) {
  const [row] = await tx<ReasonRow[]>`
    select code, label_en, label_hi, status, scope, version
    from kyc_review_reasons where code=${code}`;
  if (!row)
    throw new ApplicationError(422, "KYC_REASON_UNKNOWN", "Unknown KYC review reason code", {
      reason: "SIM_KYC_REVIEW_DECISION_REASON_UNKNOWN",
    });
  if (row.status !== "active")
    throw new ApplicationError(422, "KYC_REASON_RETIRED", "Retired KYC review reason code", {
      reason: "SIM_KYC_REVIEW_DECISION_REASON_RETIRED",
    });
  if (targetScope !== "both" && row.scope !== "both" && row.scope !== targetScope)
    throw new ApplicationError(
      422,
      "KYC_REASON_SCOPE_INVALID",
      "KYC review reason code is not valid for this target",
      { reason: "SIM_KYC_REVIEW_DECISION_REASON_SCOPE_INVALID" },
    );
  return row;
}

async function writeReasonCatalogue(
  sql: Sql,
  code: string,
  action: string,
  body: { clientRef: string; actorRef: string },
  idempotencyKey: unknown,
  write: (tx: Tx) => Promise<KycReviewReasonItem>,
): Promise<KycReviewReasonItem> {
  const clientRef = body.clientRef.toLowerCase();
  if (idempotencyKey !== body.clientRef)
    throw invalid(
      "SIM_KYC_REASON_WRITE_IDEMPOTENCY_KEY_MISMATCH",
      "Idempotency key must match clientRef",
    );
  const hash = sha(JSON.stringify([action, body]));
  return sql.begin(async (tx) => {
    const [saved] = await tx<{ request_hash: string; response: KycReviewReasonItem }[]>`
      select request_hash, response from kyc_review_reason_writes
      where code=${code} and client_ref=${clientRef}`;
    if (saved) {
      if (saved.request_hash !== hash)
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was reused", {
          reason: "SIM_KYC_REASON_WRITE_REPLAY_MISMATCH",
        });
      return saved.response;
    }
    const result = await write(tx);
    await tx`insert into kyc_review_reason_writes (code, client_ref, actor_ref, action, request_hash, response)
      values (${code}, ${clientRef}, ${body.actorRef}, ${action}, ${hash}, ${tx.json(result)})`;
    return result;
  });
}

export function createKycReviewReason(
  sql: Sql,
  body: CreateKycReviewReason,
  idempotencyKey: unknown,
) {
  const scope = body.scope ?? "both";
  return writeReasonCatalogue(sql, body.code, "create", body, idempotencyKey, async (tx) => {
    const [existing] = await tx`select 1 from kyc_review_reasons where code=${body.code}`;
    if (existing)
      throw new ApplicationError(409, "KYC_REASON_CODE_EXISTS", "Reason code already exists", {
        reason: "SIM_KYC_REASON_CREATE_CODE_EXISTS",
      });
    const [row] = await tx<ReasonRow[]>`
      insert into kyc_review_reasons (code, label_en, label_hi, status, scope, version)
      values (${body.code}, ${body.labelEn}, ${body.labelHi}, 'active', ${scope}, 1)
      returning code, label_en, label_hi, status, scope, version`;
    return formatReasonItem(row!);
  });
}

export function updateKycReviewReason(
  sql: Sql,
  code: string,
  body: UpdateKycReviewReason,
  idempotencyKey: unknown,
) {
  return writeReasonCatalogue(sql, code, `update:${code}`, body, idempotencyKey, async (tx) => {
    const [row] = await tx<ReasonRow[]>`
      select code, label_en, label_hi, status, scope, version
      from kyc_review_reasons where code=${code} for update`;
    if (!row)
      throw new ApplicationError(404, "KYC_REASON_NOT_FOUND", "Reason code not found", {
        reason: "SIM_KYC_REASON_UPDATE_TARGET_UNKNOWN",
      });
    if (row.version !== body.expectedVersion)
      throw new ApplicationError(409, "KYC_REASON_VERSION_MISMATCH", "Reason version has changed", {
        reason: "SIM_KYC_REASON_UPDATE_VERSION_CHANGED",
      });
    const nextScope = body.scope ?? row.scope;
    const [updated] = await tx<ReasonRow[]>`
      update kyc_review_reasons
      set label_en=${body.labelEn}, label_hi=${body.labelHi}, scope=${nextScope},
          version=${row.version + 1}, updated_at=now()
      where code=${code}
      returning code, label_en, label_hi, status, scope, version`;
    return formatReasonItem(updated!);
  });
}

function setKycReviewReasonStatus(
  sql: Sql,
  code: string,
  status: "active" | "retired",
  body: KycReviewReasonStateWrite,
  idempotencyKey: unknown,
) {
  const action = status === "retired" ? `retire:${code}` : `restore:${code}`;
  return writeReasonCatalogue(sql, code, action, body, idempotencyKey, async (tx) => {
    const [row] = await tx<ReasonRow[]>`
      select code, label_en, label_hi, status, scope, version
      from kyc_review_reasons where code=${code} for update`;
    if (!row)
      throw new ApplicationError(404, "KYC_REASON_NOT_FOUND", "Reason code not found", {
        reason: "SIM_KYC_REASON_STATUS_TARGET_UNKNOWN",
      });
    if (row.version !== body.expectedVersion)
      throw new ApplicationError(409, "KYC_REASON_VERSION_MISMATCH", "Reason version has changed", {
        reason: "SIM_KYC_REASON_STATUS_VERSION_CHANGED",
      });
    const [updated] = await tx<ReasonRow[]>`
      update kyc_review_reasons
      set status=${status}, version=${row.version + 1}, updated_at=now()
      where code=${code}
      returning code, label_en, label_hi, status, scope, version`;
    return formatReasonItem(updated!);
  });
}

export const retireKycReviewReason = (
  sql: Sql,
  code: string,
  body: KycReviewReasonStateWrite,
  idempotencyKey: unknown,
) => {
  if (code === "OTHER") {
    throw new ApplicationError(
      422,
      "KYC_REASON_PROTECTED",
      "The OTHER reason cannot be retired because quick upload depends on it",
      { reason: "SIM_KYC_REASON_RETIRE_OTHER_PROTECTED" },
    );
  }
  return setKycReviewReasonStatus(sql, code, "retired", body, idempotencyKey);
};

export const restoreKycReviewReason = (
  sql: Sql,
  code: string,
  body: KycReviewReasonStateWrite,
  idempotencyKey: unknown,
) => setKycReviewReasonStatus(sql, code, "active", body, idempotencyKey);
const reviewNotFound = (reason: string) =>
  new ApplicationError(404, "KYC_REVIEW_NOT_FOUND", "Review not found", { reason });
const invalid = (reason: string, message: string) =>
  new ApplicationError(422, "VALIDATION_ERROR", message, { reason });
const sha = (value: string) => createHash("sha256").update(value).digest("hex");

interface ReviewSummaryRow {
  review_id: string;
  agent_id: string;
  agent_name: string;
  agent_mobile: string;
  agent_pan: string | null;
  submitted_at: Date;
  status: string;
  decided_at: Date | null;
  version: number;
  document_count: number;
}

interface OpenReviewRow extends ReviewSummaryRow {
  documents: KycReviewDocument[];
}

interface ReviewDetailRow extends OpenReviewRow {
  assisted_by_ref?: string | null;
  capture_context?: CaptureContext | null;
  captured: AgentKycRecord["captured"];
  decision: KycReviewDecision | null;
  correction: NonNullable<ReturnType<typeof kycReviewDetailSchema.parse>["correction"]> | null;
  changes?: KycReviewChanges | null;
  files: Record<string, KycDocumentFile>;
}

const documentContentHash = (file?: KycDocumentFile) =>
  file
    ? createHash("sha256").update(Buffer.from(file.contentBase64, "base64")).digest("hex")
    : null;

const capturedFieldMap = (captured: AgentKycRecord["captured"]) => {
  const fields = new Map<string, { value: string; masked: boolean }>();
  for (const section of maskCapturedGstins(captured)) {
    for (const field of section.fields) {
      const path = `${section.key}.${field.key}`;
      if (correctionFieldSchema.safeParse(path).success) {
        fields.set(path, { value: field.value, masked: field.masked });
      }
    }
  }
  return fields;
};

export function computeKycReviewChanges(
  sourceReviewId: string,
  source: {
    captured: AgentKycRecord["captured"];
    documents: KycReviewDocument[];
    files: Record<string, KycDocumentFile>;
    decision?: KycReviewDecision | null;
  },
  next: {
    captured: AgentKycRecord["captured"];
    documents: KycReviewDocument[];
    files: Record<string, KycDocumentFile>;
  },
  reenteredSections: readonly string[] = [],
): KycReviewChanges {
  const sourceByType = new Map<
    string,
    { documentId: string; hash: string | null; doc: KycReviewDocument }[]
  >();
  for (const doc of source.documents) {
    const list = sourceByType.get(doc.type) ?? [];
    list.push({
      documentId: doc.documentId,
      hash: documentContentHash(source.files[doc.documentId]),
      doc,
    });
    sourceByType.set(doc.type, list);
  }

  // Pair the documents that did not change first, so a replaced one cannot take their source.
  const unchangedSource = new Map<string, KycReviewDocument>();
  for (const doc of next.documents) {
    const pool = sourceByType.get(doc.type) ?? [];
    const nextHash = documentContentHash(next.files[doc.documentId]);
    let matchIndex = pool.findIndex(
      (entry) =>
        entry.documentId === doc.documentId && (entry.hash === null || entry.hash === nextHash),
    );
    if (matchIndex === -1 && nextHash !== null)
      matchIndex = pool.findIndex((entry) => entry.hash === nextHash);
    if (matchIndex === -1) continue;
    const [matched] = pool.splice(matchIndex, 1);
    unchangedSource.set(doc.documentId, matched!.doc);
  }
  const documents = next.documents.map(({ documentId, type }): KycReviewDocumentChange => {
    const prevDoc = unchangedSource.get(documentId);
    if (prevDoc) {
      const previousDecision =
        prevDoc.status === "approved"
          ? ({ outcome: "approved" } as const)
          : prevDoc.status === "rejected" && prevDoc.reasonCode
            ? ({
                outcome: "rejected",
                reasonCode: prevDoc.reasonCode,
                ...(prevDoc.reasonLabel ? { reasonLabel: prevDoc.reasonLabel } : {}),
                ...(prevDoc.remark ? { remark: prevDoc.remark } : {}),
                ...(prevDoc.field ? { field: prevDoc.field } : {}),
              } as const)
            : undefined;
      return {
        documentId,
        type,
        change: "unchanged",
        ...(previousDecision ? { previousDecision } : {}),
      };
    }
    return { documentId, type, change: sourceByType.get(type)?.shift() ? "replaced" : "added" };
  });
  const removedDocumentTypes = [...sourceByType].flatMap(([type, left]) =>
    left.length ? [type] : [],
  );

  const sourceFields = capturedFieldMap(source.captured);
  const nextFields = capturedFieldMap(next.captured);
  const fields: string[] = [];
  for (const [path, { value, masked }] of nextFields) {
    // Equal masks do not prove equal values, so a masked value entered again counts as changed.
    const uncertain = masked && reenteredSections.includes(path.split(".")[0]!);
    if (uncertain || sourceFields.get(path)?.value !== value) fields.push(path);
  }
  for (const path of sourceFields.keys()) {
    if (!nextFields.has(path)) fields.push(path);
  }

  return kycReviewChangesSchema.parse({
    sourceReviewId,
    documents,
    removedDocumentTypes,
    ...(source.decision?.outcome === "rejected" && source.decision.field
      ? { previousField: source.decision.field }
      : {}),
    fields,
  });
}

const maskPan = (pan: string | null) => (pan ? "X".repeat(pan.length - 4) + pan.slice(-4) : null);

function summary(row: ReviewSummaryRow) {
  return kycReviewSummarySchema.parse({
    reviewId: row.review_id,
    agentId: row.agent_id,
    agentName: row.agent_name,
    agentMobile: row.agent_mobile,
    agentPanMasked: maskPan(row.agent_pan),
    submittedAt: row.submitted_at.toISOString(),
    status: row.status,
    decidedAt: row.decided_at?.toISOString() ?? null,
    version: row.version,
    documentCount: row.document_count,
  });
}

export async function lookupAgent(
  sql: Sql,
  { mobile, pan }: AgentLookupRequest,
): Promise<AgentLookup> {
  const normalizedPan = pan?.trim().toUpperCase();
  const [review] = await sql<
    {
      agent_id: string;
      agent_mobile: string;
      agent_pan: string | null;
      agent_name: string;
      status: string;
      kyc_status: string | null;
    }[]
  >`
    select r.agent_id, r.agent_mobile, r.agent_pan, r.agent_name, r.status, k.status as kyc_status
    from kyc_reviews r
    left join agent_kyc k on k.agent_id = r.agent_id
    where ${mobile ? sql`r.agent_mobile = ${mobile}` : sql`r.agent_pan = ${normalizedPan!}`}
    order by r.submitted_at desc, r.review_id desc
    limit 1`;
  if (review) {
    const status: AgentLookup["status"] =
      review.kyc_status === "verified" || review.status === "approved"
        ? "active"
        : review.status === "rejected" || review.kyc_status === "rejected"
          ? "inactive"
          : "pending";
    return agentLookupSchema.parse({
      agentId: review.agent_id,
      mobile: review.agent_mobile,
      mobileMasked: `XXXXXX${review.agent_mobile.slice(-4)}`,
      panMasked: maskPan(review.agent_pan),
      name: review.agent_name,
      status,
    });
  }
  if (mobile) {
    const [sub] = await sql<
      {
        id: string;
        mobile: string;
        first_name: string;
        last_name: string;
        status: AgentLookup["status"];
      }[]
    >`select id, mobile, first_name, last_name, status from sub_agents where mobile = ${mobile} limit 1`;
    if (sub) {
      return agentLookupSchema.parse({
        agentId: sub.id,
        mobile: sub.mobile,
        mobileMasked: `XXXXXX${sub.mobile.slice(-4)}`,
        panMasked: null,
        name: `${sub.first_name} ${sub.last_name}`,
        status: sub.status,
      });
    }
  }
  throw new ApplicationError(404, "NOT_FOUND", "Agent not found", {
    reason: "SIM_KYC_REVIEW_FILTER_AGENT_UNKNOWN",
  });
}

export async function listKycReviews(sql: Sql, query: KycReviewsQuery) {
  const { status, submittedFrom, submittedTo, agentMobile, agentPan, limit } = query;
  if (agentMobile && agentPan)
    throw invalid(
      "SIM_KYC_REVIEW_MOBILE_AND_PAN_FILTERS_COMBINED",
      "Supply either agentMobile or agentPan, not both",
    );
  const normalizedPan = agentPan?.trim().toUpperCase();
  let cursor: [string, string] | undefined;
  if (query.cursor) {
    try {
      cursor = cursorSchema.parse(
        JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8")),
      );
    } catch {
      throw invalid("SIM_KYC_REVIEW_CURSOR_DECODE_FAILED", "Invalid review cursor");
    }
  }
  const from = submittedFrom ? new Date(submittedFrom) : undefined;
  const end = submittedTo ? new Date(Date.parse(submittedTo) + dayMs) : undefined;
  const rows = await sql<ReviewSummaryRow[]>`
    select review_id, agent_id, agent_name, agent_mobile, agent_pan, submitted_at, status, decided_at, version,
           jsonb_array_length(documents) as document_count
    from kyc_reviews
    where true
      ${status ? sql`and status=${status}` : sql``}
      ${agentMobile ? sql`and agent_mobile=${agentMobile}` : sql``}
      ${normalizedPan ? sql`and agent_pan=${normalizedPan}` : sql``}
      ${from && end ? sql`and submitted_at >= ${from} and submitted_at < ${end}` : sql``}
      ${cursor ? sql`and (submitted_at, review_id) < (${new Date(cursor[0])}, ${cursor[1]})` : sql``}
    order by submitted_at desc, review_id desc
    limit ${limit + 1}`;
  const items = rows.slice(0, limit).map(summary);
  const last = items.at(-1);
  return {
    items,
    nextCursor: last && rows.length > limit ? encodeCursor(last.submittedAt, last.reviewId) : null,
  };
}

export async function getKycReview(sql: Sql, reviewId: string) {
  const [row] = await sql<ReviewDetailRow[]>`
    select review_id, agent_id, agent_name, agent_mobile, agent_pan, submitted_at, status, decided_at, version,
           captured, documents, decision, correction, changes, capture_context, assisted_by_ref, jsonb_array_length(documents) as document_count
    from kyc_reviews where review_id=${reviewId}`;
  if (!row) throw reviewNotFound("SIM_KYC_REVIEW_DETAIL_ROW_MISSING");
  const missingLabelCodes = new Set<string>();
  for (const doc of row.documents) {
    if (doc.reasonCode && !doc.reasonLabel) missingLabelCodes.add(doc.reasonCode);
  }
  if (row.decision?.reasonCode && !row.decision.reasonLabel) {
    missingLabelCodes.add(row.decision.reasonCode);
  }
  for (const doc of row.decision?.documents ?? []) {
    if (doc.outcome === "rejected" && !doc.reasonLabel) missingLabelCodes.add(doc.reasonCode);
  }
  const labelMap = new Map<string, KycReasonLabel>();
  if (missingLabelCodes.size) {
    const codes = [...missingLabelCodes];
    const reasons = await sql<Pick<ReasonRow, "code" | "label_en" | "label_hi">[]>`
      select code, label_en, label_hi from kyc_review_reasons where code = any(${codes})`;
    for (const r of reasons) labelMap.set(r.code, reasonLabelOf(r));
  }
  const documents = row.documents.map((doc) =>
    doc.reasonCode && !doc.reasonLabel && labelMap.has(doc.reasonCode)
      ? { ...doc, reasonLabel: labelMap.get(doc.reasonCode) }
      : doc,
  );
  const decision = row.decision
    ? {
        ...row.decision,
        ...(row.decision.reasonCode &&
        !row.decision.reasonLabel &&
        labelMap.has(row.decision.reasonCode)
          ? { reasonLabel: labelMap.get(row.decision.reasonCode) }
          : {}),
        documents: row.decision.documents.map((doc) =>
          doc.outcome === "rejected" && !doc.reasonLabel && labelMap.has(doc.reasonCode)
            ? { ...doc, reasonLabel: labelMap.get(doc.reasonCode) }
            : doc,
        ),
      }
    : null;
  const captured = maskCapturedGstins(row.captured);
  const rawEntryMode = captured
    .find((item) => item.key === "address")
    ?.fields.find((item) => item.key === "entry_mode")?.value;
  const addressEntryMode =
    rawEntryMode === "manual" || rawEntryMode === "lookup" ? rawEntryMode : undefined;
  return kycReviewDetailSchema.parse({
    ...summary(row),
    ...(row.assisted_by_ref ? { assistedByRef: row.assisted_by_ref } : {}),
    captured,
    captureContext: row.capture_context ?? undefined,
    ...(addressEntryMode ? { addressEntryMode } : {}),
    documents,
    decisionHistory: decision ? [decision] : [],
    correction: row.correction ?? undefined,
    ...(row.changes ? { changes: row.changes } : {}),
  });
}

export async function getKycReviewDocument(sql: Sql, reviewId: string, documentId: string) {
  const [row] = await sql`
    select files -> ${documentId}::text as file from kyc_reviews where review_id=${reviewId}`;
  if (!row) throw reviewNotFound("SIM_KYC_REVIEW_DOCUMENT_REVIEW_UNKNOWN");
  if (!row.file)
    throw new ApplicationError(404, "KYC_DOCUMENT_NOT_FOUND", "Document not found", {
      reason: "SIM_KYC_REVIEW_DOCUMENT_FILE_MISSING",
    });
  const file = kycDocumentFileSchema.safeParse(row.file);
  if (!file.success || file.data.documentId !== documentId || !verifiedKycDocumentBytes(file.data))
    throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Review document is unavailable", {
      reason: "SIM_KYC_REVIEW_DOCUMENT_CONTENT_INVALID",
    });
  return file.data;
}

async function writeReview<T extends KycReviewClassification | ReturnType<typeof summary>>(
  sql: Sql,
  reviewId: string,
  action: string,
  body: WriteInput,
  idempotencyKey: unknown,
  write: (tx: Tx, row: OpenReviewRow) => Promise<T>,
): Promise<T> {
  const clientRef = body.clientRef.toLowerCase();
  if (idempotencyKey !== body.clientRef)
    throw invalid(
      "SIM_KYC_REVIEW_WRITE_IDEMPOTENCY_KEY_MISMATCH",
      "Idempotency key must match clientRef",
    );
  const hash = sha(JSON.stringify([action, body]));
  const { response } = await sql.begin(async (tx) => {
    const [row] = await tx<OpenReviewRow[]>`
      select review_id, agent_id, agent_name, agent_mobile, agent_pan, submitted_at, status, decided_at, version,
             documents, jsonb_array_length(documents) as document_count
      from kyc_reviews where review_id=${reviewId} for update`;
    if (!row) throw reviewNotFound("SIM_KYC_REVIEW_WRITE_TARGET_UNKNOWN");
    const [saved] = await tx<{ request_hash: string; response: T }[]>`
      select request_hash, response from kyc_review_writes
      where review_id=${reviewId} and client_ref=${clientRef}`;
    if (saved) {
      if (saved.request_hash !== hash)
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was reused", {
          reason: "SIM_KYC_REVIEW_WRITE_REPLAY_MISMATCH",
        });
      return { response: saved.response };
    }
    if (row.status !== "pending")
      throw new ApplicationError(409, "KYC_REVIEW_CLOSED", "Review is already decided", {
        reason: "SIM_KYC_REVIEW_WRITE_STATUS_ALREADY_DECIDED",
      });
    if (body.expectedVersion !== row.version)
      throw new ApplicationError(409, "KYC_REVIEW_VERSION_MISMATCH", "Review version has changed", {
        reason: "SIM_KYC_REVIEW_WRITE_VERSION_CHANGED",
      });
    const result = await write(tx, row);
    await tx`insert into kyc_review_writes (review_id, client_ref, actor_ref, action, request_hash, response)
      values (${reviewId}, ${clientRef}, ${body.actorRef}, ${action}, ${hash}, ${tx.json(result)})`;
    return { response: result };
  });
  return response;
}

export function classifyKycReviewDocument(
  sql: Sql,
  reviewId: string,
  documentId: string,
  body: ClassifyKycReviewDocument,
  idempotencyKey: unknown,
) {
  return writeReview(
    sql,
    reviewId,
    `classify:${documentId}`,
    body,
    idempotencyKey,
    async (tx, row) => {
      const document = row.documents.find((doc) => doc.documentId === documentId);
      if (!document)
        throw new ApplicationError(404, "KYC_DOCUMENT_NOT_FOUND", "Document not found", {
          reason: "SIM_KYC_REVIEW_DOCUMENT_TYPE_TARGET_MISSING",
        });
      document.type = body.type;
      const version = row.version + 1;
      await tx`update kyc_reviews set documents=${tx.json(row.documents)}, version=${version}
      where review_id=${reviewId}`;
      return { document, version };
    },
  );
}

export async function listKycReviewChanges(sql: Sql, { after = "0", limit }: ChangesQuery) {
  if (!/^\d{1,18}$/.test(after))
    throw invalid("SIM_KYC_REVIEW_CHANGE_CURSOR_MALFORMED", "Invalid cursor");
  const rows = await sql<{ seq: string; event: KycReviewDecided }[]>`
    select seq, event from kyc_review_changes where seq > ${after}::bigint order by seq limit ${limit}`;
  return { items: rows.map(({ event }) => event), nextCursor: String(rows.at(-1)?.seq ?? after) };
}

async function emitDecision(tx: Tx, row: OpenReviewRow, outcome: KycReviewDecided["outcome"]) {
  const [application] = await tx<
    {
      application_id: string;
      source_review_id: string | null;
      agent_type: KycReviewDecided["agentType"];
    }[]
  >`
    select application_id, source_review_id, state->'app'->>'agentType' as agent_type
    from onboarding_applications where agent_id=${row.agent_id} and state->'app'->>'reviewId'=${row.review_id}`;
  const [identity] = await tx<
    {
      distributor_ref: string | null;
      is_distributor: boolean;
      initial_agent_type: KycReviewDecided["agentType"] | null;
    }[]
  >`
    select (select manager_agent_id from sub_agents where id=${row.agent_id}) as distributor_ref,
      exists(select 1 from subagent_managers where agent_id=${row.agent_id}) as is_distributor,
      (select state->'app'->>'agentType' from onboarding_applications
       where agent_id=${row.agent_id} and source_review_id is null limit 1) as initial_agent_type`;
  const event: KycReviewDecided = {
    type: "kyc_review_decided",
    reviewId: row.review_id,
    agentId: row.agent_id,
    applicationId: application?.application_id ?? null,
    applicationKind: application ? (application.source_review_id ? "rekyc" : "onboarding") : null,
    outcome,
    agentType:
      identity?.initial_agent_type ??
      application?.agent_type ??
      (identity?.is_distributor ? "distributor" : "agent"),
    distributorRef: identity?.distributor_ref ?? null,
  };
  // Allocate the sequence under a transaction lock so readers cannot skip a late commit.
  await tx`select pg_advisory_xact_lock(hashtextextended('kyc-review-changes', 0))`;
  await tx`insert into kyc_review_changes (event) values (${tx.json(event)})`;
}

export function decideKycReview(
  sql: Sql,
  reviewId: string,
  body: DecideKycReview,
  idempotencyKey: unknown,
) {
  return writeReview(sql, reviewId, "decide", body, idempotencyKey, async (tx, row) => {
    const decisions = new Map(body.documents.map((doc) => [doc.documentId, doc]));
    if (
      decisions.size !== row.documents.length ||
      row.documents.some((doc) => !decisions.has(doc.documentId))
    )
      throw invalid(
        "SIM_KYC_REVIEW_DECISION_DOCUMENT_SET_INCOMPLETE",
        "Supply one decision for every document in this review",
      );

    const approvedTypes = new Set<string>();
    let primaryReason = body.reasonCode
      ? await requireActiveReason(tx, body.reasonCode, "case")
      : null;
    const resolvedDocDecisions: KycReviewDecision["documents"] = [];
    const documents: KycReviewDocument[] = [];
    for (const doc of row.documents) {
      const decision = decisions.get(doc.documentId)!;
      if (decision.outcome === "rejected") {
        const documentReason = await requireActiveReason(tx, decision.reasonCode, "document");
        const reasonLabel = reasonLabelOf(documentReason);
        primaryReason ??= documentReason;
        documents.push({
          ...doc,
          status: "rejected",
          reasonCode: decision.reasonCode,
          reasonLabel,
          remark: decision.remark ?? null,
          field: decision.field ?? null,
        });
        resolvedDocDecisions.push({
          ...decision,
          reasonLabel,
        });
        continue;
      }
      if (approvedTypes.has(doc.type))
        throw invalid(
          "SIM_KYC_REVIEW_APPROVED_DOCUMENT_TYPES_REPEATED",
          "Approved documents must have unique types",
        );
      approvedTypes.add(doc.type);
      documents.push({
        ...doc,
        status: "approved",
        reasonCode: null,
        reasonLabel: null,
        remark: null,
        field: null,
      });
      resolvedDocDecisions.push(decision);
    }

    const now = new Date();
    const due = new Date(now);
    due.setUTCFullYear(due.getUTCFullYear() + 1);
    const version = row.version + 1;
    const approved = body.outcome === "approved";
    const decision: KycReviewDecision = {
      outcome: body.outcome,
      reasonCode: body.reasonCode ?? null,
      reasonLabel: body.reasonCode && primaryReason ? reasonLabelOf(primaryReason) : null,
      field: body.field ?? null,
      remark: body.remark,
      actorRef: body.actorRef,
      decidedAt: now.toISOString(),
      version,
      documents: resolvedDocDecisions,
    };
    await tx`update kyc_reviews set status=${body.outcome}, decided_at=${now}, version=${version},
      documents=${tx.json(documents)}, decision=${tx.json(decision)} where review_id=${reviewId}`;
    // A stale eKYC session would otherwise mask the recorded rejection as in_progress.
    await tx`delete from agent_kyc_sessions where agent_id=${row.agent_id}`;
    await tx`insert into agent_kyc (agent_id,status,verified_at,rekyc_due_at,reason_code,reason_message,updated_at)
      values (${row.agent_id},${approved ? "verified" : "rejected"},${approved ? now : null},
              ${approved ? due : null},${primaryReason?.code ?? null},${primaryReason?.label_en ?? null},${now})
      on conflict (agent_id) do update set status=excluded.status, verified_at=excluded.verified_at,
      rekyc_due_at=excluded.rekyc_due_at, reason_code=excluded.reason_code,
      reason_message=excluded.reason_message, updated_at=excluded.updated_at`;
    await emitDecision(tx, row, body.outcome);
    return summary({ ...row, status: body.outcome, decided_at: now, version });
  });
}

function captureCorrection(
  sourceCaptured: AgentKycRecord["captured"],
  fields: CorrectKycProfile["fields"],
) {
  const captured = structuredClone(sourceCaptured);
  function set(sectionKey: string, title: string, key: string, label: string, value?: string) {
    if (value === undefined) return;
    let section = captured.find((entry) => entry.key === sectionKey);
    if (!section) {
      section = { key: sectionKey, title, fields: [] };
      captured.push(section);
    }
    const field = { key, label, value, masked: false };
    const index = section.fields.findIndex((entry) => entry.key === key);
    if (index === -1) section.fields.push(field);
    else section.fields[index] = field;
  }

  set("personal", "Personal details", "name", "Full name", fields.name);
  set("personal", "Personal details", "email", "Email", fields.email);
  set("personal", "Personal details", "dob", "Date of birth", fields.dob);
  if (captured.some((section) => section.key === "business"))
    set("business", "Business", "name", "Shop name", fields.shopName);
  else set("shop", "Shop details", "shop_name", "Shop name", fields.shopName);
  set("shop", "Shop details", "address", "Shop address", fields.shopAddress);
  set("address", "Address", "proof_address", "Proof-of-address address", fields.poaAddress);
  return agentKycRecordSchema.shape.captured.parse(maskCapturedGstins(captured));
}

export async function lockKycReviewCreation(tx: Tx, agentId: string) {
  await tx`select pg_advisory_xact_lock(hashtextextended(${`kyc-review-create:${agentId.toLowerCase()}`}, 0))`;
}

export function correctKycProfile(
  sql: Sql,
  reviewId: string,
  body: CorrectKycProfile,
  idempotencyKey: unknown,
) {
  if (idempotencyKey !== body.clientRef)
    throw invalid(
      "SIM_KYC_REVIEW_CORRECTION_IDEMPOTENCY_KEY_MISMATCH",
      "Idempotency key must match clientRef",
    );
  const hash = sha(JSON.stringify(["correct-profile", body]));
  return sql.begin(async (tx) => {
    const [source] = await tx<ReviewDetailRow[]>`
      select review_id, agent_id, agent_name, agent_mobile, agent_pan, submitted_at, status, decided_at,
             version, captured, documents, files, decision
      from kyc_reviews where review_id=${reviewId} for update`;
    if (!source) throw reviewNotFound("SIM_KYC_REVIEW_CORRECTION_SOURCE_UNKNOWN");
    const [saved] = await tx<
      { request_hash: string; response: ReturnType<typeof kycCorrectionResultSchema.parse> }[]
    >`
      select request_hash, response from kyc_review_writes
      where review_id=${reviewId} and client_ref=${body.clientRef}`;
    if (saved) {
      if (saved.request_hash !== hash)
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was reused", {
          reason: "SIM_KYC_PROFILE_CORRECTION_REPLAY_MISMATCH",
        });
      return saved.response;
    }

    await lockKycReviewCreation(tx, source.agent_id);
    const [open] =
      await tx`select 1 from kyc_reviews where agent_id=${source.agent_id} and status='pending'`;
    if (open)
      throw new ApplicationError(
        409,
        "KYC_REVIEW_OPEN",
        "The agent already has a pending KYC review",
        { reason: "SIM_KYC_REVIEW_CORRECTION_PENDING_REVIEW_EXISTS" },
      );
    const [latest] = await tx<{ review_id: string }[]>`select review_id from kyc_reviews
      where agent_id=${source.agent_id} order by submitted_at desc, review_id desc limit 1`;
    if (source.version !== body.expectedVersion || latest?.review_id !== reviewId)
      throw new ApplicationError(
        409,
        "KYC_REVIEW_VERSION_MISMATCH",
        "Use the latest completed KYC review version",
        { reason: "SIM_KYC_REVIEW_CORRECTION_SOURCE_STALE" },
      );

    await requireActiveReason(tx, body.reasonCode, "both");
    const now = new Date();
    const submittedAt = new Date(Math.max(now.getTime(), source.submitted_at.getTime() + 1));
    const adultYear = String(now.getUTCFullYear() - 18).padStart(4, "0");
    const adultDate = adultYear + now.toISOString().slice(4, 10);
    if (body.fields.dob && body.fields.dob > adultDate)
      throw invalid(
        "SIM_KYC_REVIEW_CORRECTION_AGENT_UNDERAGE",
        "The agent must be at least 18 years old",
      );

    const files = { ...source.files };
    const replacements = new Map<string, KycDocumentFile>();
    let replacementBytes = 0;
    for (const file of body.replacements ?? []) {
      if (
        !source.documents.some((doc) => doc.documentId === file.documentId) ||
        replacements.has(file.documentId)
      )
        throw invalid(
          "SIM_KYC_REVIEW_CORRECTION_REPLACEMENT_TARGET_INVALID",
          "Each replacement must target a distinct document in the source review",
        );
      replacementBytes += file.sizeBytes;
      if (replacementBytes > 10 * 1024 * 1024 || !verifiedKycDocumentBytes(file))
        throw invalid(
          "SIM_KYC_REVIEW_CORRECTION_FILE_INVALID_OR_OVERSIZED",
          "Replacement document content is invalid or exceeds the upload limit",
        );
      replacements.set(file.documentId, file);
    }
    const documents = source.documents.map((doc): KycReviewDocument => {
      const pending = { ...doc, status: "pending", reasonCode: null } as const;
      const file = replacements.get(doc.documentId);
      if (!file) return pending;
      const documentId = `d${randomUUID()}`;
      delete files[doc.documentId];
      files[documentId] = { ...file, documentId };
      return {
        ...pending,
        documentId,
        contentType: file.contentType,
        sizeBytes: file.sizeBytes,
        uploadedAt: now.toISOString(),
      };
    });
    const newId = `kr_${randomUUID()}`;
    const agentName = body.fields.name ?? source.agent_name;
    const correction = {
      sourceReviewId: reviewId,
      actorRef: body.actorRef,
      reasonCode: body.reasonCode,
      reason: body.reason,
    };
    const nextCaptured = captureCorrection(source.captured, body.fields);
    const changes = computeKycReviewChanges(reviewId, source, {
      captured: nextCaptured,
      documents,
      files,
    });
    const rows = await tx<ReviewSummaryRow[]>`insert into kyc_reviews
      (review_id,agent_id,agent_mobile,agent_pan,agent_name,submitted_at,captured,documents,files,correction,changes)
      values (${newId},${source.agent_id},${source.agent_mobile},${source.agent_pan?.toUpperCase() ?? null},${agentName},${submittedAt},
        ${tx.json(nextCaptured)},${tx.json(documents)},${tx.json(files)},${tx.json(correction)},${tx.json(changes)})
      on conflict do nothing
      returning review_id, agent_id, agent_name, agent_mobile, agent_pan, submitted_at, status, decided_at,
                version, jsonb_array_length(documents) as document_count`;
    if (!rows[0])
      throw new ApplicationError(
        409,
        "KYC_REVIEW_OPEN",
        "The agent already has a pending KYC review",
        { reason: "SIM_KYC_REVIEW_CORRECTION_INSERT_CONFLICT" },
      );
    const result = kycCorrectionResultSchema.parse(summary(rows[0]));
    await tx`insert into kyc_review_writes (review_id, client_ref, actor_ref, action, request_hash, response)
      values (${reviewId}, ${body.clientRef}, ${body.actorRef}, 'correct-profile', ${hash}, ${tx.json(result)})`;
    return result;
  });
}

export const kycReviewSeedSchema = z.strictObject({
  agents: z
    .array(
      z.strictObject({
        agentId: z.uuid(),
        mobile: z.string().regex(/^999900000[1-6]$/),
        pan: panSchema.optional(),
        status: z.enum(["pending", "approved"]).default("pending"),
      }),
    )
    .min(1)
    .max(6),
});

export async function seedKycReviews(sql: Sql, { agents }: z.infer<typeof kycReviewSeedSchema>) {
  const today = new Date().setUTCHours(0, 0, 0, 0);
  for (const { agentId, mobile, pan, status } of agents) {
    const agentPan = (pan ?? `ABCDE123${mobile.at(-1)}F`).toUpperCase();
    const reviewId = `kr_${sha(`kyc-review:${agentId.toLowerCase()}`).slice(0, 24)}`;
    const submittedAt = new Date(today - (Number(mobile.at(-1)) - 1) * dayMs);
    const record = await getAgentKycRecord(sql, agentId);
    const personal = record.captured.find((section) => section.key === "personal")!;
    personal.fields.find((field) => field.key === "mobile")!.value = `XXXXXX${mobile.slice(-4)}`;
    const name = personal.fields.find((field) => field.key === "name")!.value;
    const captured = record.captured.filter((section) => section.key !== "ekyc");
    captured.push({
      key: "pan",
      title: "PAN",
      fields: [{ key: "number", label: "PAN number", value: maskPan(agentPan)!, masked: true }],
    });
    const documents = record.documents.map((doc) => {
      const documentId = `d${sha(`${reviewId}:${doc.documentId}`).slice(0, 24)}`;
      return kycReviewDocumentSchema.parse({
        ...doc,
        documentId,
        uploadedAt: submittedAt.toISOString(),
        status: "pending",
        reasonCode: null,
      });
    });
    const files: Record<string, KycDocumentFile> = {};
    for (const [index, doc] of documents.entries()) {
      const file = await getAgentKycDocument(sql, agentId, record.documents[index]!.documentId);
      files[doc.documentId] = { ...file, documentId: doc.documentId };
    }
    const decidedAt = status === "approved" ? submittedAt : null;
    if (status === "approved") {
      await sql`insert into kyc_reviews (review_id, agent_id, agent_mobile, agent_pan, agent_name, status, submitted_at, decided_at, captured, documents, files)
        values (${reviewId}, ${agentId}, ${mobile}, ${agentPan}, ${name}, 'approved', ${submittedAt}, ${decidedAt}, ${sql.json(captured)},
                ${sql.json(documents)}, ${sql.json(files)})
        on conflict (review_id) do update set status = 'approved', decided_at = excluded.decided_at`;
    } else {
      await sql`insert into kyc_reviews (review_id, agent_id, agent_mobile, agent_pan, agent_name, submitted_at, captured, documents, files)
        values (${reviewId}, ${agentId}, ${mobile}, ${agentPan}, ${name}, ${submittedAt}, ${sql.json(captured)},
                ${sql.json(documents)}, ${sql.json(files)}) on conflict do nothing`;
    }
  }
}

export async function resetKycReviews(tx: Tx, agentIds: string[]) {
  const reviews = await tx<{ agent_id: string; decided_at: Date | null }[]>`
    delete from kyc_reviews where agent_id = any(${tx.array(agentIds)}::uuid[]) returning agent_id, decided_at`;
  for (const review of reviews) {
    if (review.decided_at)
      await tx`delete from agent_kyc where agent_id=${review.agent_id} and updated_at=${review.decided_at}`;
  }
}
