import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  agentKycRecordSchema,
  agentLookupSchema,
  kycCorrectionResultSchema,
  kycDocumentFileSchema,
  kycReviewDetailSchema,
  kycReviewDocumentSchema,
  kycReviewParamsSchema,
  kycReviewSummarySchema,
  panSchema,
  type AgentKycRecord,
  type AgentLookup,
  type AgentLookupRequest,
  type ClassifyKycReviewDocument,
  type DecideKycReview,
  type CorrectKycProfile,
  type KycDocumentFile,
  type KycReviewClassification,
  type KycReviewDecision,
  type KycReviewDecided,
  type KycReviewDocument,
  type KycReviewsQuery,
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
export const reviewReasons = {
  items: [
    { code: "DOCUMENT_UNREADABLE", label: "Document is unreadable" },
    { code: "KYC_DOCUMENT_MISMATCH", label: "Document details do not match the agent record" },
    { code: "DOCUMENT_EXPIRED", label: "Document has expired" },
    { code: "INFORMATION_MISMATCH", label: "Submitted information does not match" },
    { code: "OTHER", label: "Other (see remark)" },
  ],
};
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
  capture_context?: CaptureContext | null;
  captured: AgentKycRecord["captured"];
  decision: KycReviewDecision | null;
  correction: NonNullable<ReturnType<typeof kycReviewDetailSchema.parse>["correction"]> | null;
  files: Record<string, KycDocumentFile>;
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
           captured, documents, decision, correction, capture_context, jsonb_array_length(documents) as document_count
    from kyc_reviews where review_id=${reviewId}`;
  if (!row) throw reviewNotFound("SIM_KYC_REVIEW_DETAIL_ROW_MISSING");
  const captured = maskCapturedGstins(row.captured);
  const rawEntryMode = captured
    .find((item) => item.key === "address")
    ?.fields.find((item) => item.key === "entry_mode")?.value;
  const addressEntryMode =
    rawEntryMode === "manual" || rawEntryMode === "lookup" ? rawEntryMode : undefined;
  return kycReviewDetailSchema.parse({
    ...summary(row),
    captured,
    captureContext: row.capture_context ?? undefined,
    ...(addressEntryMode ? { addressEntryMode } : {}),
    documents: row.documents,
    decisionHistory: row.decision ? [row.decision] : [],
    correction: row.correction ?? undefined,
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

function reason(code: string) {
  const found = reviewReasons.items.find((item) => item.code === code);
  if (!found)
    throw invalid("SIM_KYC_REVIEW_DECISION_REASON_UNKNOWN", "Unknown KYC review reason code");
  return found;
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
    let primaryReason = body.reasonCode ? reason(body.reasonCode) : null;
    const documents = row.documents.map((doc): KycReviewDocument => {
      const decision = decisions.get(doc.documentId)!;
      if (decision.outcome === "rejected") {
        const documentReason = reason(decision.reasonCode);
        primaryReason ??= documentReason;
        return {
          ...doc,
          status: "rejected",
          reasonCode: decision.reasonCode,
          field: decision.field ?? null,
        };
      }
      if (approvedTypes.has(doc.type))
        throw invalid(
          "SIM_KYC_REVIEW_APPROVED_DOCUMENT_TYPES_REPEATED",
          "Approved documents must have unique types",
        );
      approvedTypes.add(doc.type);
      return { ...doc, status: "approved", reasonCode: null, field: null };
    });

    const now = new Date();
    const due = new Date(now);
    due.setUTCFullYear(due.getUTCFullYear() + 1);
    const version = row.version + 1;
    const approved = body.outcome === "approved";
    const decision: KycReviewDecision = {
      outcome: body.outcome,
      reasonCode: body.reasonCode ?? null,
      field: body.field ?? null,
      remark: body.remark,
      actorRef: body.actorRef,
      decidedAt: now.toISOString(),
      version,
      documents: body.documents,
    };
    await tx`update kyc_reviews set status=${body.outcome}, decided_at=${now}, version=${version},
      documents=${tx.json(documents)}, decision=${tx.json(decision)} where review_id=${reviewId}`;
    // A stale eKYC session would otherwise mask the recorded rejection as in_progress.
    await tx`delete from agent_kyc_sessions where agent_id=${row.agent_id}`;
    await tx`insert into agent_kyc (agent_id,status,verified_at,rekyc_due_at,reason_code,reason_message,updated_at)
      values (${row.agent_id},${approved ? "verified" : "rejected"},${approved ? now : null},
              ${approved ? due : null},${primaryReason?.code ?? null},${primaryReason?.label ?? null},${now})
      on conflict (agent_id) do update set status=excluded.status, verified_at=excluded.verified_at,
      rekyc_due_at=excluded.rekyc_due_at, reason_code=excluded.reason_code,
      reason_message=excluded.reason_message, updated_at=excluded.updated_at`;
    await emitDecision(tx, row, body.outcome);
    return summary({ ...row, status: body.outcome, decided_at: now, version });
  });
}

function captureCorrection(
  captured: AgentKycRecord["captured"],
  fields: CorrectKycProfile["fields"],
) {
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
             version, captured, documents, files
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

    reason(body.reasonCode);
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
    const rows = await tx<ReviewSummaryRow[]>`insert into kyc_reviews
      (review_id,agent_id,agent_mobile,agent_pan,agent_name,submitted_at,captured,documents,files,correction)
      values (${newId},${source.agent_id},${source.agent_mobile},${source.agent_pan?.toUpperCase() ?? null},${agentName},${submittedAt},
        ${tx.json(captureCorrection(source.captured, body.fields))},${tx.json(documents)},${tx.json(files)},${tx.json(correction)})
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
