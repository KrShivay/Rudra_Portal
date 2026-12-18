import { and, asc, eq, isNotNull, ne, notExists, or, sql } from "drizzle-orm";
import { CoreProblemError, type CoreClient } from "../../core/contract/client.js";
import { decideTransactionSchema, type Transaction } from "../../core/contract/schemas.js";
import {
  auditLog,
  creditDecisions,
  creditEdits,
  creditRequests,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { getCredit, type CreditDb, type CreditTx } from "./repository.js";
import type { CreditView } from "./types.js";

const notCancellable = (reason: string) =>
  new ApplicationError(409, "NOT_CANCELLABLE", "Credit request cannot be cancelled", { reason });

export function createCreditDecisions({
  db,
  core,
  apply,
  publish,
}: {
  db: CreditDb;
  core: CoreClient;
  apply: (tx: CreditTx, result: Transaction) => Promise<CreditView | null>;
  publish: (agentId: string, view: CreditView) => Promise<void>;
}) {
  async function processOne(requestId: string, id?: string) {
    const change = await db.transaction(async (tx) => {
      const [entry] = await tx
        .select({
          row: creditDecisions,
          coreId: creditRequests.coreId,
          agentId: creditRequests.agentId,
        })
        .from(creditDecisions)
        .innerJoin(creditRequests, eq(creditDecisions.requestId, creditRequests.id))
        .where(
          and(
            eq(creditDecisions.status, "queued"),
            id ? eq(creditDecisions.id, id) : undefined,
            notExists(
              tx
                .select({ id: creditEdits.id })
                .from(creditEdits)
                .where(
                  and(
                    eq(creditEdits.requestId, creditRequests.id),
                    eq(creditEdits.status, "queued"),
                  ),
                ),
            ),
            or(isNotNull(creditRequests.coreId), ne(creditRequests.state, "pending")),
            sql`(${creditDecisions.processedAt} is null or ${creditDecisions.processedAt}
            + least(300, power(2, least(${creditDecisions.attempts}, 9))) * interval '1 second' <= now())`,
          ),
        )
        .orderBy(asc(creditDecisions.createdAt), asc(creditDecisions.id))
        .limit(1)
        .for("update", { of: creditDecisions, skipLocked: true });
      if (!entry) return { processed: false } as const;

      const { row, coreId, agentId } = entry;
      const record = (
        status: typeof creditDecisions.$inferSelect.status,
        lastError: string | null,
      ) =>
        tx
          .update(creditDecisions)
          .set({
            status,
            attempts: row.attempts + 1,
            lastError,
            processedAt: sql`clock_timestamp()`,
          })
          .where(eq(creditDecisions.id, row.id));

      if (coreId === null) {
        await record("conflict", "CORE_TRANSACTION_NOT_FOUND");
        return { processed: true } as const;
      }

      const body = decideTransactionSchema.parse({
        decision: row.decision,
        decidedBy: row.decidedBy,
        note: row.note ?? undefined,
        reasonCode: row.reasonCode ?? undefined,
      });
      let status: "applied" | "conflict" = "applied";
      let result: Transaction | null;
      try {
        try {
          result = await core.decideTransaction(coreId, body, { requestId });
        } catch (error) {
          if (!(
            error instanceof CoreProblemError &&
            error.status === 409 &&
            error.code === "ALREADY_DECIDED"
          ))
            throw error;
          status = "conflict";
          result = await core.findTransaction(row.requestId, { requestId });
        }
      } catch (error) {
        await record("queued", error instanceof CoreProblemError ? error.code : "CORE_UNAVAILABLE");
        return { processed: true } as const;
      }

      if (
        !result ||
        result.service !== "credit" ||
        result.clientRef !== row.requestId ||
        result.agentId !== agentId ||
        result.id !== coreId ||
        (result.state !== "success" && result.state !== "failed")
      ) {
        await record("queued", "CORE_DECISION_UNCONFIRMED");
        return { processed: true } as const;
      }
      const view = await apply(tx, result);
      await record(status, status === "conflict" ? "ALREADY_DECIDED" : null);
      return { processed: true, agentId, view } as const;
    });
    if (change.view) await publish(change.agentId, change.view);
    return change.processed;
  }

  return {
    async processDecisions(requestId: string) {
      for (let count = 0; count < 5; count++) {
        if (!(await processOne(requestId))) break;
      }
    },
    async cancel(
      agentId: string,
      id: string,
      remarks: string,
      context: { requestId: string; ip: string },
    ) {
      const decisionId = await db.transaction(async (tx) => {
        const [row] = await tx
          .select({ state: creditRequests.state })
          .from(creditRequests)
          .where(and(eq(creditRequests.id, id), eq(creditRequests.agentId, agentId)))
          .for("update");
        if (!row)
          throw new ApplicationError(404, "CREDIT_REQUEST_NOT_FOUND", "Credit request not found", {
            reason: "CREDIT_CANCEL_REQUEST_MISSING",
          });
        if (row.state !== "pending") throw notCancellable("CREDIT_CANCEL_REQUEST_NOT_PENDING");
        const [decision] = await tx
          .insert(creditDecisions)
          .values({
            requestId: id,
            actor: "agent",
            decision: "cancel",
            decidedBy: agentId,
            note: remarks,
          })
          .onConflictDoNothing({ target: creditDecisions.requestId })
          .returning({ id: creditDecisions.id });
        if (!decision) {
          const [existing] = await tx
            .select()
            .from(creditDecisions)
            .where(eq(creditDecisions.requestId, id));
          if (existing?.decision === "cancel" && existing.note === remarks) return existing.id;
          throw notCancellable("CREDIT_CANCEL_DECISION_CONFLICT");
        }
        await tx.insert(auditLog).values({
          ...context,
          actorId: agentId,
          action: "credit.cancel",
          target: id,
        });
        return decision.id;
      });
      await processOne(context.requestId, decisionId);
      return getCredit(db, agentId, id);
    },
  };
}
