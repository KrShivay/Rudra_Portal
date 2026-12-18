import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
import type { Config } from "../../platform/config.js";
import {
  auditLog,
  creditDecisions,
  creditEdits,
  creditRequests,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import {
  duplicateUtr,
  ensureCreditSlip,
  ensureCreditUtr,
  getCredit,
  type CreditDb,
} from "./repository.js";
import type { CreditView, EditCredit } from "./types.js";

type EditContext = CoreCallContext & { agentId: string; idempotencyKey: string; ip: string };
const operation = "credit.edit";
const pending = (reason: string) =>
  new ApplicationError(409, "CREDIT_EDIT_PENDING", "Credit edit is processing", { reason });
const notPending = (reason: string) =>
  new ApplicationError(409, "CREDIT_EDIT_NOT_PENDING", "Credit request is not pending", { reason });
const conflict = (reason: string) =>
  new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict", { reason });

function rejection(code: string | null): ApplicationError {
  if (code === "DUPLICATE_UTR") return duplicateUtr("CREDIT_CORE_EDIT_UTR_DUPLICATE");
  if (code === "ALREADY_DECIDED" || code === "TRANSACTION_NOT_FOUND")
    return notPending("CREDIT_CORE_EDIT_REQUEST_NOT_PENDING");
  if (code === "IDEMPOTENCY_CONFLICT") return conflict("CORE_CREDIT_EDIT_IDEMPOTENCY_CONFLICT");
  return new ApplicationError(422, "VALIDATION_ERROR", "Credit edit rejected", {
    reason: "CREDIT_CORE_EDIT_VALIDATION_REJECTED",
  });
}

export function createCreditEdits({
  db,
  core,
  config,
  idem,
  checkDate,
  publish,
}: {
  db: CreditDb;
  core: CoreClient;
  config: Config;
  idem: ReturnType<typeof createIdempotencyStore>;
  checkDate: (date: string, at: Date) => void;
  publish: (agentId: string, view: CreditView) => Promise<void>;
}) {
  async function processEdit(id: string, context: CoreCallContext) {
    const result = await db.transaction(async (tx) => {
      const [entry] = await tx
        .select({
          edit: creditEdits,
          coreId: creditRequests.coreId,
          agentId: creditRequests.agentId,
        })
        .from(creditEdits)
        .innerJoin(creditRequests, eq(creditEdits.requestId, creditRequests.id))
        .where(eq(creditEdits.id, id))
        .for("update", { of: creditEdits, skipLocked: true });
      if (!entry) return null;
      const { edit, coreId, agentId } = entry;
      if (edit.status !== "queued") return edit;

      try {
        await core.updateCreditRequest(
          coreId!,
          {
            agentId,
            clientRef: edit.id,
            depositDate: edit.depositDate,
            utr: edit.utr,
          },
          context,
        );
      } catch (error) {
        const unavailable =
          error instanceof CoreOutcomeUnknownError ||
          error instanceof CoreUnavailableError ||
          (error instanceof CoreProblemError && error.status >= 500);
        if (!unavailable && !(error instanceof CoreProblemError)) throw error;
        const processedAt = new Date();
        if (unavailable) {
          await tx.update(creditEdits).set({ processedAt }).where(eq(creditEdits.id, id));
          return edit;
        }
        const errorCode = (error as CoreProblemError).code;
        await tx
          .update(creditEdits)
          .set({ status: "rejected", errorCode, processedAt })
          .where(eq(creditEdits.id, id));
        return { ...edit, status: "rejected" as const, errorCode };
      }

      const { requestId, depositDate, utr, branch, branchCode, remarks, slipId } = edit;
      const processedAt = new Date();
      // A decision may arrive after Core applied the edit. Preserve the accepted metadata
      // alongside that decision without changing the local transaction state.
      await tx
        .update(creditRequests)
        .set({
          depositDate,
          utr,
          branch,
          branchCode,
          remarks,
          slipId,
          updatedAt: sql`greatest(${creditRequests.updatedAt}, ${processedAt.toISOString()}::timestamptz)`,
        })
        .where(eq(creditRequests.id, requestId));
      await tx
        .update(creditEdits)
        .set({ status: "applied", processedAt })
        .where(eq(creditEdits.id, id));
      return { ...edit, status: "applied" as const, agentId };
    });
    if (result && "agentId" in result)
      await publish(result.agentId, await getCredit(db, result.agentId, result.requestId));
    return result;
  }

  return {
    async edit(id: string, input: EditCredit, context: EditContext) {
      const { agentId, idempotencyKey, ip, requestId, traceparent } = context;
      const hash = requestHash({ id, input });
      const token = await idem.acquire(agentId, idempotencyKey);
      if (!token) throw pending("CREDIT_EDIT_LOCK_BUSY");
      try {
        const editId = await db.transaction(async (tx) => {
          const existing = await idem.find(agentId, idempotencyKey, tx);
          if (existing) {
            if (
              existing.operation !== operation ||
              existing.requestHash !== hash ||
              !existing.resourceId
            )
              throw conflict("CREDIT_EDIT_REPLAY_MISMATCH");
            return existing.resourceId;
          }

          const [row] = await tx
            .select()
            .from(creditRequests)
            .where(and(eq(creditRequests.id, id), eq(creditRequests.agentId, agentId)))
            .for("update");
          if (!row)
            throw new ApplicationError(
              404,
              "CREDIT_REQUEST_NOT_FOUND",
              "Credit request not found",
              { reason: "CREDIT_EDIT_REQUEST_MISSING" },
            );
          if (row.state !== "pending") throw notPending("CREDIT_EDIT_REQUEST_NOT_PENDING");
          if (!row.coreId) throw pending("CREDIT_EDIT_CORE_REFERENCE_MISSING");
          const [decision] = await tx
            .select({ id: creditDecisions.id })
            .from(creditDecisions)
            .where(eq(creditDecisions.requestId, id));
          if (decision) throw notPending("CREDIT_EDIT_DECISION_ALREADY_RECORDED");
          const [active] = await tx
            .select({ id: creditEdits.id })
            .from(creditEdits)
            .where(and(eq(creditEdits.requestId, id), eq(creditEdits.status, "queued")));
          if (active) throw pending("CREDIT_EDIT_ALREADY_QUEUED");

          const at = new Date();
          const depositDate = input.depositDate ?? row.depositDate;
          const utr = input.utr === undefined ? row.utr : input.utr;
          const branch = input.branchName ?? row.branch;
          const branchCode = input.branchCode ?? row.branchCode;
          const remarks = input.remarks ?? row.remarks;
          const slipId = input.slipId ?? row.slipId;
          if (input.depositDate !== undefined) checkDate(depositDate, at);
          const fieldErrors: Record<string, FieldMessage> = {};
          if (!branch) fieldErrors.branchName = "FIELD_BRANCH_NAME";
          if (!branchCode) fieldErrors.branchCode = "FIELD_BRANCH_CODE";
          if (!remarks) fieldErrors.remarks = "FIELD_CREDIT_REMARKS";
          if (!slipId) fieldErrors.slipId = "FIELD_SLIP_REQUIRED";
          if (utr === null && row.mode !== "cash") fieldErrors.utr = "FIELD_CREDIT_UTR";
          if (!branch || !branchCode || !remarks || !slipId || Object.keys(fieldErrors).length)
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              "Complete the credit request fields",
              { reason: "CREDIT_EDIT_FIELDS_INCOMPLETE", fieldErrors },
            );
          if (slipId !== row.slipId) await ensureCreditSlip(tx, agentId, slipId, row.id);
          if (utr) await ensureCreditUtr(tx, row.accountId, utr, row.id);
          const [edit] = await tx
            .insert(creditEdits)
            .values({
              requestId: id,
              previousSlipId: row.slipId,
              previous: {
                utr: row.utr,
                depositDate: row.depositDate,
                branch: row.branch,
                branchCode: row.branchCode,
                remarks: row.remarks,
              },
              slipId,
              utr,
              depositDate,
              branch,
              branchCode,
              remarks,
            })
            .returning({ id: creditEdits.id });
          await idem.insert(tx, {
            agentId,
            key: idempotencyKey,
            operation,
            requestHash: hash,
            resourceId: edit!.id,
            responseStatus: 200,
            createdAt: at,
            expiresAt: new Date(at.getTime() + config.IDEMPOTENCY_TTL_SECONDS * 1000),
          });
          await tx.insert(auditLog).values({
            actorId: agentId,
            action: operation,
            target: id,
            requestId,
            ip,
            meta: { editId: edit!.id },
          });
          return edit!.id;
        });
        const edit = await processEdit(editId, { requestId, traceparent });
        if (!edit || edit.status === "queued") throw pending("CREDIT_EDIT_PROCESSING_INCOMPLETE");
        if (edit.status === "rejected") throw rejection(edit.errorCode);
        return await getCredit(db, agentId, id);
      } finally {
        await idem.release(agentId, idempotencyKey, token);
      }
    },
    async processEdits(requestId: string) {
      const rows = await db
        .select({ id: creditEdits.id })
        .from(creditEdits)
        .where(
          and(
            eq(creditEdits.status, "queued"),
            or(
              isNull(creditEdits.processedAt),
              lt(creditEdits.processedAt, new Date(Date.now() - 5000)),
            ),
          ),
        )
        .orderBy(asc(creditEdits.processedAt), asc(creditEdits.createdAt))
        .limit(5);
      for (const { id } of rows) await processEdit(id, { requestId });
    },
  };
}
