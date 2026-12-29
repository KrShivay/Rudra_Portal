import type { AuditContext } from "../../platform/audit.js";
import { coreUnavailable } from "../../platform/core.js";
import type { CoreReviews } from "./core.js";
import type { Classification, Decision } from "./core-schemas.js";
import { decisionReasonCodes, noReview, type createKycRepository } from "./repository.js";
import { localReviewStatus } from "./schemas.js";

export function createKycService(
  repository: ReturnType<typeof createKycRepository>,
  core: CoreReviews,
) {
  // Coalesce simultaneous list requests in this process. The database cursor claim covers replicas.
  let inFlight: Promise<{ syncPending: boolean; pages: number }> | undefined;

  async function enrichPage(cursor: string | null, requestId: string) {
    const page = await core.list(cursor, requestId);
    if (cursor && page.nextCursor === cursor) throw coreUnavailable("STAFF_KYC_CURSOR_REPEATED");
    const terminal = page.items.filter(({ status }) => status !== "pending");
    const versions = new Map(
      terminal.length
        ? (await repository.projectedVersions(terminal.map(({ reviewId }) => reviewId))).map(
            ({ reviewId, version }) => [reviewId, version],
          )
        : [],
    );
    const items = await Promise.all(
      page.items.map(async (summary) => {
        if (
          summary.status !== "pending" &&
          (versions.get(summary.reviewId) ?? 0) < summary.version
        ) {
          const detail = await coreDetail(summary.reviewId, requestId);
          if (detail.version < summary.version || detail.status === "pending")
            throw coreUnavailable("STAFF_KYC_REVIEW_DETAILS_INVALID");
          return { summary: detail, reasonCodes: decisionReasonCodes(detail) };
        }
        return { summary, reasonCodes: [] };
      }),
    );
    return { nextCursor: page.nextCursor, items };
  }

  async function syncPage(requestId: string) {
    const state = await repository.syncState();
    // Always fetch and apply the newest page first so fresh reviews are never blocked behind an older scan.
    const newest = await enrichPage(null, requestId);
    if (!state.cursor) {
      await repository.applyPage(state, newest.nextCursor, newest.items);
      return { syncPending: Boolean((await repository.syncState()).cursor), pages: 1 };
    }
    const nextState = await repository.applyPage(state, state.cursor, newest.items);
    if (!nextState) {
      return { syncPending: Boolean((await repository.syncState()).cursor), pages: 1 };
    }
    const older = await enrichPage(state.cursor, requestId);
    await repository.applyPage(nextState, older.nextCursor, older.items);
    return { syncPending: Boolean((await repository.syncState()).cursor), pages: 2 };
  }

  async function coreDetail(id: string, requestId: string) {
    const detail = await core.detail(id, requestId);
    if (detail.reviewId !== id) throw coreUnavailable("STAFF_KYC_REVIEW_ID_MISMATCH");
    return detail;
  }

  async function accessible(context: AuditContext, id: string) {
    const [current] = await repository.current(id);
    if (context.actor!.role === "kyc_officer" && current?.officer?.id !== context.actor!.id)
      throw noReview("STAFF_KYC_ACCESS_ASSIGNED_OFFICER_MISMATCH");
    return current?.officer ?? null;
  }

  function syncWithCounts(requestId: string) {
    inFlight ??= syncPage(requestId).finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  }

  function sync(requestId: string) {
    return syncWithCounts(requestId).then((result) => result.syncPending);
  }

  return {
    sync,
    syncWithCounts,
    async exportSyncPending(requestId: string) {
      const state = await repository.syncState();
      // Export the report projection after its scan completes. Do not restart a completed scan.
      return state.cursor || state.revision === 0 ? sync(requestId) : false;
    },
    async detail(context: AuditContext, id: string) {
      const officer = await accessible(context, id);
      const [detail, assignments] = await Promise.all([
        coreDetail(id, context.requestId),
        repository.assignments(id),
      ]);
      const assistedBy = detail.assistedByRef
        ? await repository.resolveAssistedBy(detail.assistedByRef)
        : undefined;
      const rawEntryMode = detail.captured
        .find((entry) => entry.key === "address")
        ?.fields.find((entry) => entry.key === "entry_mode")?.value;
      const addressEntryMode =
        detail.addressEntryMode ??
        (rawEntryMode === "manual" || rawEntryMode === "lookup" ? rawEntryMode : undefined);
      return {
        ...detail,
        ...(addressEntryMode ? { addressEntryMode } : {}),
        status: localReviewStatus(detail.status, officer?.id ?? null),
        officer,
        assignments,
        ...(assistedBy ? { assistedBy } : {}),
      };
    },
    async document(context: AuditContext, id: string, doc: string) {
      await accessible(context, id);
      const document = await core.document(id, doc, context.requestId);
      if (document.documentId !== doc) throw coreUnavailable("STAFF_KYC_DOCUMENT_ID_MISMATCH");
      return document;
    },
    async classify(context: AuditContext, id: string, doc: string, body: Classification) {
      await accessible(context, id);
      return repository.write(
        context,
        id,
        "classified",
        async (tx, review) => {
          if (context.actor!.role === "kyc_officer" && review?.officerId !== context.actor!.id)
            throw noReview("STAFF_KYC_CLASSIFICATION_ASSIGNED_OFFICER_CHANGED");
          const result = await core.classify(id, doc, body, context.actor!.id, context.requestId);
          if (result.document.documentId !== doc)
            throw coreUnavailable("STAFF_KYC_DOCUMENT_DECISION_ID_MISMATCH");
          if (review) await repository.updateOpenVersion(tx, id, result.version);
          return result;
        },
        { target: `${id}/${doc}`, reason: body.type },
      );
    },
    async decide(context: AuditContext, id: string, body: Decision) {
      await accessible(context, id);
      return repository.write(
        context,
        id,
        "decided",
        async (tx, review) => {
          if (review?.officerId !== context.actor!.id)
            throw noReview("STAFF_KYC_DECISION_ASSIGNED_OFFICER_MISMATCH");
          const result = await core.decide(id, body, context.actor!.id, context.requestId);
          if (result.reviewId !== id || result.status !== body.outcome)
            throw coreUnavailable("STAFF_KYC_REVIEW_DECISION_RESULT_MISMATCH");
          const reasons = [
            ...new Set([
              ...(body.reasonCode ? [body.reasonCode] : []),
              ...body.documents.flatMap((doc) =>
                doc.outcome === "rejected" ? [doc.reasonCode] : [],
              ),
            ]),
          ].sort();
          await repository.persist(tx, result, reasons);
          return { ...result, status: localReviewStatus(result.status, review.officerId) };
        },
        { target: id, reason: body.outcome },
      );
    },
    reassign: (context: AuditContext, id: string, officerId: string, reason: string) =>
      repository.reassign(context, id, officerId, reason, () => coreDetail(id, context.requestId)),
    reasons: core.reasons,
  };
}
