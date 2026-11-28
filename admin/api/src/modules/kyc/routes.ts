import { Readable } from "node:stream";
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
  classifyKycReviewDocumentSchema,
  decideKycReviewSchema,
  documentParams,
  kycReviewClassificationSchema,
  kycReviewReasonsSchema,
  kycReviewSummarySchema,
  mobileSchema,
  profileCorrection,
  profileCorrectionResult,
  profileLookupResult,
  profileSubject,
  type ReviewDetail,
  reviewParams,
} from "./core-schemas.js";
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
  const mine = auth.requireRole("kyc_officer");
  const manager = auth.requireRole("kyc_manager");
  const read = auth.requireRole("kyc_officer", "kyc_manager");
  const errors = { ...targetErrors, 503: problemSchema };
  const writeErrors = { ...errors, 409: problemSchema };
  const csvType = "text/csv";

  api.get(
    "/kyc/queue",
    {
      preHandler: mine,
      schema: {
        summary: "List reviews assigned to the signed-in KYC officer",
        querystring: queueQuery,
        response: { 200: queuePage, ...errors },
      },
    },
    async (request) => {
      const { limit, cursor, reference, agentMobile, actionable, sort } = request.query;
      const after = decodeCursor(cursor);
      if (after && sort.startsWith("status_") && !after.status)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid status cursor", ["cursor"]);
      const syncPending = await service.sync(request.id);
      const rows = await repository.queue(
        request.staff!.user.id,
        limit + 1,
        { reference, agentMobile, actionable: actionable === "true", sort },
        after,
      );
      const assignedElsewhere =
        rows.length === 0 && reference && !agentMobile
          ? await repository.assignedElsewhere(reference, request.staff!.user.id)
          : false;
      return {
        ...page(rows, limit, syncPending, sort.startsWith("status_")),
        ...(assignedElsewhere ? { assignedElsewhere: true } : {}),
      };
    },
  );

  api.get(
    "/kyc/open",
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
        throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid status cursor", ["cursor"]);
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
    "/kyc/queue/counts",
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
    "/kyc/reviews/:reviewId",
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
    "/kyc/reviews/:reviewId/documents/:documentId",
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
      if (!bytes) throw coreUnavailable();
      await repository.auditDocument(context, `${reviewId}/${documentId}`);
      return sendDocument(reply, file.contentType, bytes);
    },
  );

  api.put(
    "/kyc/reviews/:reviewId/documents/:documentId/type",
    {
      preHandler: auth.requireGrant("kyc_document_verification", "kyc_officer", "kyc_manager"),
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
    "/kyc/reviews/:reviewId/decision",
    {
      preHandler: mine,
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
    "/kyc/reviews/:reviewId/reassign",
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
    "/kyc/officers",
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
    "/kyc/dashboard",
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
    "/kyc/reports",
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
      const syncPending = await service.sync(request.id);
      const { id, role } = request.staff!.user;
      const rows = await repository.report(
        filters,
        role === "kyc_officer" ? id : undefined,
        range,
        limit + 1,
        after,
      );
      return page(rows, limit, syncPending);
    },
  );

  api.post(
    "/kyc/reports/export",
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
        );
      const rows = await repository.report(request.body, undefined, range, exportLimit + 1);
      if (rows.length > exportLimit)
        throw new ApplicationError(
          422,
          "KYC_EXPORT_LIMIT",
          "Narrow the filters to export at most 10,000 rows",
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
    "/kyc/reasons",
    {
      preHandler: read,
      schema: {
        summary: "List Core KYC rejection reasons",
        response: { 200: kycReviewReasonsSchema, ...errors },
      },
    },
    (request) => service.reasons(request.id),
  );

  api.post(
    "/kyc/crm/agents",
    {
      preHandler: auth.requireGrant("kyc_crm_agent"),
      schema: {
        summary: "Find the local agent profile by exact mobile",
        body: profileSubject,
        response: {
          200: z.object({
            id: z.uuid(),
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
          ...targetErrors,
        },
      },
    },
    (request) => repository.agentProfile(request.body.agentMobile),
  );

  const edit = auth.requireGrant("kyc_profile_edit");
  async function requireProfileReview(agentMobile: string, reviewId: string, review: ReviewDetail) {
    const agent = await repository.agentProfile(agentMobile);
    if (
      review.agentId !== agent.id ||
      review.agentMobile !== agentMobile ||
      review.reviewId !== reviewId
    )
      throw new ApplicationError(404, "KYC_REVIEW_NOT_FOUND", "Review not found for this agent");
  }

  api.post(
    "/kyc/profile/lookup",
    {
      preHandler: edit,
      schema: {
        summary: "Find the agent's latest review and editable profile by mobile",
        body: profileSubject,
        response: { 200: profileLookupResult, ...errors },
      },
    },
    async (request) => {
      const { agentMobile } = request.body;
      const agent = await repository.agentProfile(agentMobile);
      const page = await core.list(null, request.id, agentMobile);
      const latest = page.items.find(
        (review) => review.agentId === agent.id && review.agentMobile === agentMobile,
      );
      if (!latest)
        throw new ApplicationError(404, "KYC_REVIEW_NOT_FOUND", "This agent has no KYC review");
      const [review, reasons] = await Promise.all([
        core.detail(latest.reviewId, request.id),
        core.reasons(request.id),
      ]);
      if (
        review.reviewId !== latest.reviewId ||
        review.agentId !== agent.id ||
        review.agentMobile !== agentMobile
      )
        throw coreUnavailable();
      return { ...review, fields: editableFields(review), reasons: reasons.items };
    },
  );

  api.get(
    "/kyc/profile/reviews/:reviewId/documents/:documentId",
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
      if (file.documentId !== documentId) throw coreUnavailable();
      const bytes = verifiedDocument(file);
      if (!bytes) throw coreUnavailable();
      await repository.auditDocument(
        auditContext(request, request.staff!.user),
        `${reviewId}/${documentId}`,
      );
      return sendDocument(reply, file.contentType, bytes);
    },
  );

  api.patch(
    "/kyc/profile",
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
        throw coreUnavailable();
      await appendAudit(db, context, "kyc.profile.corrected", pending.reviewId, reason);
      return pending;
    },
  );
}
