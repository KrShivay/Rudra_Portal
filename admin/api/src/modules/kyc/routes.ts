import { Readable } from "node:stream";
import { validationLanguage } from "@rd/server-kit/validation-fields";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { appendAudit, auditContext } from "../../platform/audit.js";
import { coreUnavailable } from "../../platform/core.js";
import type { Database } from "../../platform/db.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import {
  contentResponse,
  documentExtensions,
  exportLimit,
  reportCsv,
  verifiedDocument,
} from "./content.js";
import type { CoreReviews } from "./core.js";
import {
  adminCreateKycReviewReasonSchema,
  adminKycReviewReasonStateSchema,
  adminUpdateKycReviewReasonSchema,
  classifyKycReviewDocumentSchema,
  decideKycReviewSchema,
  documentParams,
  isPanInput,
  kycReviewClassificationSchema,
  kycReviewReasonItemSchema,
  kycReviewReasonParamsSchema,
  kycReviewReasonsQuerySchema,
  kycReviewReasonsSchema,
  kycReviewSummarySchema,
  mobileSchema,
  profileCorrection,
  profileCorrectionResult,
  profileLookupResult,
  profileSubject,
  quickUploadInputSchema,
  quickUploadResultSchema,
  type ReviewDetail,
  reviewParams,
} from "./core-schemas.js";
import { kycFieldMessages } from "./messages.js";
import { createKycRepository } from "./repository.js";
import {
  assignment,
  counts,
  dashboardQuery,
  dashboardResponse,
  decodeCursor,
  detailResponse,
  encodeCursor,
  filtersSchema,
  officer,
  instantRange,
  openCasesQuery,
  queuePage,
  queueQuery,
  reportInput,
  reportRow,
  submissionRange,
} from "./schemas.js";
import { createKycService } from "./service.js";
import { startKycSyncScheduler } from "./sync-scheduler.js";

function page<Row extends { submittedAt: string; reviewId: string }>(
  rows: Row[],
  limit: number,
  syncPending: boolean,
  statusCursor = false,
) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      last && rows.length > limit
        ? encodeCursor(
            statusCursor ? last : { submittedAt: last.submittedAt, reviewId: last.reviewId },
          )
        : null,
    syncPending,
  };
}

function sendDocument(
  reply: FastifyReply,
  contentType: keyof typeof documentExtensions,
  bytes: Buffer,
) {
  return reply
    .type(contentType)
    .header("Content-Length", bytes.length)
    .header("Content-Disposition", `inline; filename="document.${documentExtensions[contentType]}"`)
    .header("X-Content-Type-Options", "nosniff")
    .header("Content-Security-Policy", "default-src 'none'; sandbox")
    .send(Readable.from([bytes]));
}

function editableFields(review: ReviewDetail) {
  function field(section: string, key: string) {
    return review.captured
      .find((entry) => entry.key === section)
      ?.fields.find((entry) => entry.key === key && !entry.masked)?.value;
  }

  return {
    name: field("personal", "name") ?? review.agentName,
    email: field("personal", "email") ?? "",
    dob: field("personal", "dob") ?? "",
    shopName: field("business", "name") ?? field("shop", "shop_name") ?? "",
    shopAddress: field("shop", "address") ?? "",
    poaAddress:
      field("address", "proof_address") ??
      ["line1", "line2", "city", "district", "state", "pincode"]
        .map((key) => field("address", key))
        .filter(Boolean)
        .join(", "),
  };
}

export function registerKycRoutes(
  app: FastifyInstance,
  db: Database["db"],
  core: CoreReviews,
  auth: AuthService,
  syncOptions?: { redis: Redis; intervalMs: number; coreConfigured: boolean },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const repository = createKycRepository(db);
  const service = createKycService(repository, core);
  if (syncOptions?.coreConfigured && syncOptions.intervalMs > 0) {
    const scheduler = startKycSyncScheduler({
      intervalMs: syncOptions.intervalMs,
      redis: syncOptions.redis,
      logger: app.log,
      sync: service.syncWithCounts,
    });
    app.addHook("onClose", scheduler.stop);
  }
  const mine = auth.requirePermission("kyc.cases.mine");
  const decide = auth.requirePermission("kyc.cases.decide");
  const manager = auth.requirePermission("kyc.cases.manage");
  const read = auth.requirePermission("kyc.cases.read");
  const reasonsManage = auth.requirePermission("kyc.reasons.manage");
  // Admins edit the reason list without having access to KYC cases.
  const reasonsRead = auth.requireAnyPermission("kyc.cases.read", "kyc.reasons.manage");
  const errors = { ...targetErrors, 503: problemSchema };
  const writeErrors = { ...errors, 409: problemSchema };
  const csvType = "text/csv";

  async function resolveReviewFilter(
    {
      agentMobile,
      agentPan,
      agentCode,
    }: { agentMobile?: string; agentPan?: string; agentCode?: string },
    requestId: string,
  ): Promise<{ agentMobile?: string; agentId?: string; empty?: boolean }> {
    if (agentCode) {
      const agent = await repository.agentByCode(BigInt(agentCode));
      return agent ? { agentMobile: agent.mobile, agentId: agent.id } : { empty: true };
    }
    const pan = agentPan ?? (agentMobile && isPanInput(agentMobile) ? agentMobile : undefined);
    if (!pan) return { agentMobile };
    try {
      const agent = await core.lookupAgent({ pan }, requestId);
      return { agentId: agent.agentId };
    } catch (error) {
      if (error instanceof ApplicationError && error.status === 404) return { empty: true };
      throw error;
    }
  }

  api.get(
    "/queue",
    {
      preHandler: mine,
      schema: {
        summary: "List reviews assigned to the signed-in KYC officer",
        querystring: queueQuery,
        response: { 200: queuePage, ...errors },
      },
    },
    async (request) => {
      const { limit, cursor, reference, agentMobile, agentPan, agentCode, actionable, sort } =
        request.query;
      const after = decodeCursor(cursor);
      if (after && sort.startsWith("status_") && !after.status)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid status cursor", ["cursor"], {
          reason: "STAFF_KYC_REVIEW_LIST_STATUS_CURSOR_MISSING_STATUS",
        });
      const resolved = await resolveReviewFilter({ agentMobile, agentPan, agentCode }, request.id);
      const syncPending = await service.sync(request.id);
      if (resolved.empty) return { items: [], nextCursor: null, syncPending };
      const rows = await repository.queue(
        request.staff!.user.id,
        limit + 1,
        {
          reference,
          agentMobile: resolved.agentMobile,
          agentId: resolved.agentId,
          actionable: actionable === "true",
          sort,
        },
        after,
      );
      const assignedElsewhere =
        rows.length === 0 && reference && !agentMobile && !agentPan && !agentCode
          ? await repository.assignedElsewhere(reference, request.staff!.user.id)
          : false;
      return {
        ...page(rows, limit, syncPending, sort.startsWith("status_")),
        ...(assignedElsewhere ? { assignedElsewhere: true } : {}),
      };
    },
  );

  api.get(
    "/open",
    {
      preHandler: manager,
      schema: {
        summary: "List all open reviews across officers for KYC managers",
        querystring: openCasesQuery,
        response: { 200: queuePage, ...errors },
      },
    },
    async (request) => {
      const { limit, cursor, officerId, unassigned, sort } = request.query;
      const after = decodeCursor(cursor);
      if (after && sort.startsWith("status_") && !after.status)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid status cursor", ["cursor"], {
          reason: "STAFF_KYC_OPEN_CASE_STATUS_CURSOR_MISSING_STATUS",
        });
      const syncPending = await service.sync(request.id);
      return page(
        await repository.openCases(
          limit + 1,
          { officerId, unassigned: unassigned === "true", sort },
          after,
        ),
        limit,
        syncPending,
        sort.startsWith("status_"),
      );
    },
  );

  api.get(
    "/queue/counts",
    {
      preHandler: mine,
      schema: {
        summary: "Count the signed-in KYC officer's reviews by status",
        response: {
          200: z.object({ counts, syncPending: queuePage.shape.syncPending }),
          ...errors,
        },
      },
    },
    async (request) => {
      const syncPending = await service.sync(request.id);
      return { counts: await repository.queueCounts(request.staff!.user.id), syncPending };
    },
  );

  api.get(
    "/reviews/:reviewId",
    {
      preHandler: read,
      schema: {
        summary: "Read a review and its assignment history",
        params: reviewParams,
        response: { 200: detailResponse, ...errors },
      },
    },
    (request) =>
      service.detail(auditContext(request, request.staff!.user), request.params.reviewId),
  );

  api.get(
    "/reviews/:reviewId/documents/:documentId",
    {
      preHandler: read,
      schema: {
        summary: "Read verified KYC document content",
        params: documentParams,
        response: { 200: z.unknown(), ...errors },
      },
      config: { swaggerTransform: contentResponse(Object.keys(documentExtensions)) },
    },
    async (request, reply) => {
      const context = auditContext(request, request.staff!.user);
      const { reviewId, documentId } = request.params;
      const file = await service.document(context, reviewId, documentId);
      const bytes = verifiedDocument(file);
      if (!bytes) throw coreUnavailable("STAFF_KYC_REVIEW_DOCUMENT_CONTENT_INVALID");
      await repository.auditDocument(context, `${reviewId}/${documentId}`);
      return sendDocument(reply, file.contentType, bytes);
    },
  );

  api.put(
    "/reviews/:reviewId/documents/:documentId/type",
    {
      preHandler: auth.requirePermission("kyc.documents.verify"),
      schema: {
        summary: "Classify a document on an open review",
        params: documentParams,
        body: classifyKycReviewDocumentSchema,
        response: { 200: kycReviewClassificationSchema, ...writeErrors },
      },
    },
    (request) =>
      service.classify(
        auditContext(request, request.staff!.user),
        request.params.reviewId,
        request.params.documentId,
        request.body,
      ),
  );

  api.post(
    "/reviews/:reviewId/decision",
    {
      preHandler: decide,
      schema: {
        summary: "Decide a review assigned to the signed-in KYC officer",
        params: reviewParams,
        body: decideKycReviewSchema,
        response: {
          200: kycReviewSummarySchema.extend({ status: reportRow.shape.status }),
          ...writeErrors,
        },
      },
    },
    (request) =>
      service.decide(
        auditContext(request, request.staff!.user),
        request.params.reviewId,
        request.body,
      ),
  );

  api.post(
    "/reviews/:reviewId/reassign",
    {
      preHandler: manager,
      schema: {
        summary: "Assign or reassign an open review to an active KYC officer",
        params: reviewParams,
        body: z.strictObject({ officerId: z.uuid(), reason: z.string().trim().min(1).max(500) }),
        response: { 200: z.object({ officer, assignment }), ...writeErrors },
      },
    },
    (request) =>
      service.reassign(
        auditContext(request, request.staff!.user),
        request.params.reviewId,
        request.body.officerId,
        request.body.reason,
      ),
  );

  api.get(
    "/officers",
    {
      preHandler: manager,
      schema: {
        summary: "List active KYC officers eligible for assignment",
        response: { 200: z.array(officer), ...authenticatedErrors },
      },
    },
    () => repository.officers(),
  );

  api.get(
    "/dashboard",
    {
      preHandler: manager,
      schema: {
        summary: "Count reviews and officer assignments for up to 31 submission days",
        querystring: dashboardQuery,
        response: { 200: dashboardResponse, ...errors },
      },
    },
    async (request) => {
      const range = submissionRange(request.query, 31);
      const syncPending = await service.sync(request.id);
      return { ...(await repository.dashboard(range)), syncPending };
    },
  );

  api.post(
    "/reports",
    {
      preHandler: read,
      schema: {
        summary: "Page reviews for up to seven days of submissions",
        body: reportInput,
        response: { 200: queuePage, ...errors },
      },
    },
    async (request) => {
      const { limit, cursor, ...filters } = request.body;
      const range = instantRange(filters, 7);
      const after = decodeCursor(cursor);
      const resolved = await resolveReviewFilter(filters, request.id);
      const syncPending = await service.sync(request.id);
      if (resolved.empty) return { items: [], nextCursor: null, syncPending };
      const { id, role } = request.staff!.user;
      const rows = await repository.report(
        { ...filters, agentMobile: resolved.agentMobile, agentId: resolved.agentId },
        role === "kyc_officer" ? id : filters.officerId,
        range,
        limit + 1,
        after,
      );
      return page(rows, limit, syncPending);
    },
  );

  api.post(
    "/reports/export",
    {
      preHandler: manager,
      schema: {
        summary: "Export up to 10,000 review rows for up to seven days of submissions",
        body: filtersSchema,
        response: { 200: z.unknown(), ...errors },
      },
      config: { swaggerTransform: contentResponse([csvType]) },
    },
    async (request, reply) => {
      const range = instantRange(request.body, 7);
      if (await service.exportSyncPending(request.id))
        throw new ApplicationError(
          503,
          "KYC_SYNC_PENDING",
          "Review sync is in progress. Retry the export.",
          undefined,
          { reason: "STAFF_KYC_EXPORT_REVIEW_SYNC_INCOMPLETE" },
        );
      const resolved = await resolveReviewFilter(request.body, request.id);
      const rows = resolved.empty
        ? []
        : await repository.report(
            { ...request.body, agentMobile: resolved.agentMobile, agentId: resolved.agentId },
            request.body.officerId,
            range,
            exportLimit + 1,
          );
      if (rows.length > exportLimit)
        throw new ApplicationError(
          422,
          "KYC_EXPORT_LIMIT",
          "Narrow the filters to export at most 10,000 rows",
          undefined,
          { reason: "STAFF_KYC_EXPORT_ROW_CAP_EXCEEDED" },
        );
      const csv = reportCsv(
        rows.map((row) => [
          row.reviewId,
          row.agentMobile,
          row.status,
          row.officer?.name ?? null,
          row.submittedAt,
          row.decidedAt,
          row.reasonCodes.join("|"),
        ]),
      );
      await repository.auditExport(auditContext(request, request.staff!.user));
      return reply
        .type(`${csvType}; charset=utf-8`)
        .header("Content-Disposition", 'attachment; filename="kyc-reviews.csv"')
        .send(Readable.from([csv]));
    },
  );

  api.get(
    "/reasons",
    {
      preHandler: reasonsRead,
      schema: {
        summary: "List Core KYC rejection reasons",
        querystring: kycReviewReasonsQuerySchema,
        response: { 200: kycReviewReasonsSchema, ...errors },
      },
    },
    (request) => service.reasons(request.id, request.query.includeRetired),
  );

  api.post(
    "/reasons",
    {
      preHandler: reasonsManage,
      schema: {
        operationId: "createKycReviewReason",
        summary: "Add a KYC review rejection reason to Core catalogue",
        body: adminCreateKycReviewReasonSchema,
        response: { 200: kycReviewReasonItemSchema, ...writeErrors },
      },
    },
    async (request) => {
      const { reason, ...body } = request.body;
      const context = auditContext(request, request.staff!.user);
      const item = await core.createReason(body, request.staff!.user.id, request.id);
      await appendAudit(db, context, "kyc.reason.create", item.code, reason);
      return item;
    },
  );

  api.put(
    "/reasons/:code",
    {
      preHandler: reasonsManage,
      schema: {
        operationId: "updateKycReviewReason",
        summary: "Edit labels or scope on a KYC review rejection reason",
        params: kycReviewReasonParamsSchema,
        body: adminUpdateKycReviewReasonSchema,
        response: { 200: kycReviewReasonItemSchema, ...writeErrors },
      },
    },
    async (request) => {
      const { reason, ...body } = request.body;
      const context = auditContext(request, request.staff!.user);
      const item = await core.updateReason(
        request.params.code,
        body,
        request.staff!.user.id,
        request.id,
      );
      await appendAudit(db, context, "kyc.reason.update", item.code, reason);
      return item;
    },
  );

  api.post(
    "/reasons/:code/retire",
    {
      preHandler: reasonsManage,
      schema: {
        operationId: "retireKycReviewReason",
        summary: "Retire a KYC review rejection reason",
        params: kycReviewReasonParamsSchema,
        body: adminKycReviewReasonStateSchema,
        response: { 200: kycReviewReasonItemSchema, ...writeErrors },
      },
    },
    async (request) => {
      const { reason, ...body } = request.body;
      if (request.params.code === "OTHER") {
        throw new ApplicationError(
          422,
          "KYC_REASON_PROTECTED",
          "The OTHER rejection reason cannot be retired.",
          ["code"],
          { reason: "STAFF_KYC_REASON_RETIRE_OTHER_PROTECTED" },
        );
      }
      const context = auditContext(request, request.staff!.user);
      const item = await core.retireReason(
        request.params.code,
        body,
        request.staff!.user.id,
        request.id,
      );
      await appendAudit(db, context, "kyc.reason.retire", item.code, reason);
      return item;
    },
  );

  api.post(
    "/reasons/:code/restore",
    {
      preHandler: reasonsManage,
      schema: {
        operationId: "restoreKycReviewReason",
        summary: "Restore a retired KYC review rejection reason",
        params: kycReviewReasonParamsSchema,
        body: adminKycReviewReasonStateSchema,
        response: { 200: kycReviewReasonItemSchema, ...writeErrors },
      },
    },
    async (request) => {
      const { reason, ...body } = request.body;
      const context = auditContext(request, request.staff!.user);
      const item = await core.restoreReason(
        request.params.code,
        body,
        request.staff!.user.id,
        request.id,
      );
      await appendAudit(db, context, "kyc.reason.restore", item.code, reason);
      return item;
    },
  );

  api.post(
    "/crm/agents",
    {
      preHandler: auth.requirePermission("kyc.crm.read"),
      schema: {
        summary: "Find the local agent profile by exact mobile, PAN, or 8-digit agent code",
        body: profileSubject,
        response: {
          200: z.object({
            id: z.uuid(),
            agentCode: z.string(),
            mobile: mobileSchema,
            name: z.string(),
            role: z.string(),
            status: z.string(),
            business: z
              .object({
                name: z.string(),
                pinCode: z.string(),
                postOffice: z.string(),
                district: z.string(),
                state: z.string(),
              })
              .nullable(),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const { agentMobile, agentPan, agentCode } = request.body;
      if (agentCode) return repository.agentProfileByCode(BigInt(agentCode));
      const pan = agentPan ?? (agentMobile && isPanInput(agentMobile) ? agentMobile : undefined);
      if (!pan) return repository.agentProfile(agentMobile!);
      const resolved = await core.lookupAgent({ pan }, request.id);
      return repository.agentProfile(resolved.mobile);
    },
  );

  const edit = auth.requirePermission("kyc.profile.edit");
  async function requireProfileReview(agentMobile: string, reviewId: string, review: ReviewDetail) {
    const agent = await repository.agentProfile(agentMobile);
    if (
      review.agentId !== agent.id ||
      review.agentMobile !== agentMobile ||
      review.reviewId !== reviewId
    )
      throw new ApplicationError(
        404,
        "KYC_REVIEW_NOT_FOUND",
        "Review not found for this agent",
        undefined,
        { reason: "STAFF_KYC_AGENT_REVIEW_ID_MISMATCH" },
      );
  }

  api.post(
    "/profile/lookup",
    {
      preHandler: edit,
      schema: {
        summary:
          "Find the agent's latest review and editable profile by mobile, PAN, or 8-digit agent code",
        body: profileSubject,
        response: { 200: profileLookupResult, ...errors },
      },
    },
    async (request) => {
      const { agentMobile: rawMobile, agentPan, agentCode } = request.body;
      const agent = agentCode
        ? await repository.agentProfileByCode(BigInt(agentCode))
        : await (async () => {
            const pan = agentPan ?? (rawMobile && isPanInput(rawMobile) ? rawMobile : undefined);
            const resolved = pan ? await core.lookupAgent({ pan }, request.id) : undefined;
            return repository.agentProfile(resolved?.mobile ?? rawMobile!);
          })();
      const agentMobile = agent.mobile;
      const page = await core.list(null, request.id, agentMobile);
      const latest = page.items.find(
        (review) => review.agentId === agent.id && review.agentMobile === agentMobile,
      );
      if (!latest)
        throw new ApplicationError(
          404,
          "KYC_REVIEW_NOT_FOUND",
          "This agent has no KYC review",
          undefined,
          { reason: "STAFF_KYC_PROFILE_LOOKUP_LATEST_REVIEW_MISSING" },
        );
      const [review, reasons] = await Promise.all([
        core.detail(latest.reviewId, request.id),
        core.reasons(request.id),
      ]);
      if (
        review.reviewId !== latest.reviewId ||
        review.agentId !== agent.id ||
        review.agentMobile !== agentMobile
      )
        throw coreUnavailable("STAFF_KYC_AGENT_REFERENCE_INVALID");
      return { ...review, fields: editableFields(review), reasons: reasons.items };
    },
  );

  api.get(
    "/profile/reviews/:reviewId/documents/:documentId",
    {
      preHandler: edit,
      schema: {
        summary: "View a verified source document for profile correction",
        params: documentParams,
        response: { 200: z.unknown(), ...errors },
      },
      config: { swaggerTransform: contentResponse(Object.keys(documentExtensions)) },
    },
    async (request, reply) => {
      const { reviewId, documentId } = request.params;
      const review = await core.detail(reviewId, request.id);
      await requireProfileReview(review.agentMobile, reviewId, review);
      const file = await core.document(reviewId, documentId, request.id);
      if (file.documentId !== documentId)
        throw coreUnavailable("STAFF_KYC_AGENT_DOCUMENT_ID_MISMATCH");
      const bytes = verifiedDocument(file);
      if (!bytes) throw coreUnavailable("STAFF_KYC_AGENT_DOCUMENT_CONTENT_INVALID");
      await repository.auditDocument(
        auditContext(request, request.staff!.user),
        `${reviewId}/${documentId}`,
      );
      return sendDocument(reply, file.contentType, bytes);
    },
  );

  api.patch(
    "/profile",
    {
      bodyLimit: 14 * 1024 * 1024,
      preHandler: edit,
      schema: {
        summary: "Open a new pending review for a staff profile correction",
        body: profileCorrection,
        response: { 200: profileCorrectionResult, 413: problemSchema, ...writeErrors },
      },
    },
    async (request) => {
      const { agentMobile, reviewId, ...body } = request.body;
      const context = auditContext(request, request.staff!.user);
      let bytes = 0;
      for (const file of body.replacements ?? []) {
        bytes += file.sizeBytes;
        if (bytes > 10 * 1024 * 1024 || !verifiedDocument(file))
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Invalid replacement document or upload limit exceeded",
            undefined,
            { reason: "STAFF_KYC_PROFILE_REPLACEMENTS_INVALID_OR_OVERSIZED" },
          );
      }
      const review = await core.detail(reviewId, request.id);
      await requireProfileReview(agentMobile, reviewId, review);
      const reason = `${body.reasonCode}: ${body.reason}`;
      await appendAudit(db, context, "kyc.profile.corrected.requested", reviewId, reason);
      const pending = await core.correct(reviewId, body, request.staff!.user.id, request.id);
      if (
        pending.reviewId === reviewId ||
        pending.agentId !== review.agentId ||
        pending.agentMobile !== agentMobile
      )
        throw coreUnavailable("STAFF_KYC_PROFILE_CORRECTION_RESULT_MISMATCH");
      await appendAudit(db, context, "kyc.profile.corrected", pending.reviewId, reason);
      return pending;
    },
  );

  api.post(
    "/profile/quick-upload",
    {
      bodyLimit: 5 * 1024 * 1024,
      preHandler: edit,
      schema: {
        summary:
          "Replace a single agent KYC image (employee photo, bank proof, or PAN) with required remarks",
        body: quickUploadInputSchema,
        response: { 200: quickUploadResultSchema, 413: problemSchema, ...writeErrors },
      },
    },
    async (request) => {
      const { agentMobile, imageType, remarks, clientRef, file } = request.body;
      const lang = validationLanguage(request.headers["accept-language"]);
      const context = auditContext(request, request.staff!.user);
      if (!verifiedDocument({ ...file, documentId: "quick-upload" }))
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          kycFieldMessages.invalidImageFile.en,
          ["file"],
          {
            reason: "STAFF_KYC_QUICK_IMAGE_CONTENT_UNVERIFIED",
            fieldErrors: { file: kycFieldMessages.invalidImageFile[lang] },
          },
        );
      let agent: Awaited<ReturnType<typeof repository.agentProfile>>;
      try {
        agent = await repository.agentProfile(agentMobile);
      } catch (error) {
        if (error instanceof ApplicationError && error.status === 404)
          throw new ApplicationError(
            404,
            "NOT_FOUND",
            kycFieldMessages.mobileNotFound.en,
            ["agentMobile"],
            {
              reason: "STAFF_KYC_QUICK_IMAGE_MOBILE_LOOKUP_EMPTY",
              fieldErrors: { agentMobile: kycFieldMessages.mobileNotFound[lang] },
            },
          );
        throw error;
      }
      const reviews = await core.list(null, request.id, agentMobile);
      const latest = reviews.items.find(
        (review) => review.agentId === agent.id && review.agentMobile === agentMobile,
      );
      if (!latest)
        throw new ApplicationError(
          404,
          "KYC_REVIEW_NOT_FOUND",
          "This agent has no KYC review",
          undefined,
          { reason: "STAFF_KYC_QUICK_IMAGE_LATEST_REVIEW_MISSING" },
        );
      const review = await core.detail(latest.reviewId, request.id);
      if (
        review.reviewId !== latest.reviewId ||
        review.agentId !== agent.id ||
        review.agentMobile !== agentMobile
      )
        throw coreUnavailable("STAFF_KYC_REVIEW_FILTER_RESULT_INVALID");
      const targetDoc = review.documents.find((doc) => doc.type === imageType);
      if (!targetDoc)
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          kycFieldMessages.documentTypeMissing.en,
          ["imageType"],
          {
            reason: "STAFF_KYC_QUICK_IMAGE_TARGET_TYPE_MISSING",
            fieldErrors: { imageType: kycFieldMessages.documentTypeMissing[lang] },
          },
        );
      const reason = `QUICK_UPLOAD (${imageType}): ${remarks}`;
      await appendAudit(
        db,
        context,
        "kyc.quick_upload.requested",
        `${review.reviewId}/${targetDoc.documentId}`,
        reason,
      );
      const pending = await core.correct(
        review.reviewId,
        {
          expectedVersion: review.version,
          clientRef,
          reasonCode: "OTHER",
          reason: remarks,
          fields: {},
          replacements: [{ ...file, documentId: targetDoc.documentId }],
        },
        request.staff!.user.id,
        request.id,
      );
      if (
        pending.reviewId === review.reviewId ||
        pending.agentId !== review.agentId ||
        pending.agentMobile !== agentMobile
      )
        throw coreUnavailable("STAFF_KYC_IMAGE_CORRECTION_RESULT_MISMATCH");
      await appendAudit(
        db,
        context,
        "kyc.quick_upload.completed",
        `${pending.reviewId}/${targetDoc.documentId}`,
        reason,
      );
      return { ...pending, replacedDocumentId: targetDoc.documentId, imageType };
    },
  );
}
