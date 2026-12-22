import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, ilike, lt, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  agents,
  backofficeUsers,
  creditAccounts,
  creditDecisions,
  creditRequests,
  creditSlips,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { Sealer } from "../../platform/sealed.js";
import {
  accountCursor,
  requestCursor,
  type AccountFilters,
  type AccountInput,
  type AccountPatch,
  type DecisionInput,
  type RequestFilters,
  type RequestView,
} from "./schemas.js";

const dayMs = 86_400_000;
const pageSize = 50;
const notFound = () =>
  new ApplicationError(404, "NOT_FOUND", "Credit request not found", undefined, {
    reason: "STAFF_CREDIT_REQUEST_ID_UNKNOWN",
  });
function checkDepositAccount(row: typeof creditAccounts.$inferSelect) {
  if (row.depositDetails && !row.depositDetails.accountNumber.endsWith(row.accountLast4))
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "Company account numbers do not match",
      ["depositDetails.accountNumber"],
      { reason: "STAFF_CREDIT_DEPOSIT_ACCOUNT_SUFFIX_MISMATCH" },
    );
}
type CreditDb = Database["db"];
type CreditTx = Parameters<Parameters<CreditDb["transaction"]>[0]>[0];

function requestRows(db: CreditDb | CreditTx) {
  return db
    .select({
      request: creditRequests,
      agent: { id: agents.id, name: agents.name, mobile: agents.mobile },
      account: {
        id: creditAccounts.id,
        bankName: creditAccounts.bankName,
        accountLast4: creditAccounts.accountLast4,
      },
      slipContentType: creditSlips.contentType,
      decisionStatus: creditDecisions.status,
      decidedBy: sql<string | null>`case when ${creditDecisions.actor} = 'agent'
        then ${agents.name} else ${backofficeUsers.name} end`,
    })
    .from(creditRequests)
    .innerJoin(agents, eq(agents.id, creditRequests.agentId))
    .innerJoin(creditAccounts, eq(creditAccounts.id, creditRequests.accountId))
    .leftJoin(creditSlips, eq(creditSlips.id, creditRequests.slipId))
    .leftJoin(creditDecisions, eq(creditDecisions.requestId, creditRequests.id))
    .leftJoin(
      backofficeUsers,
      and(eq(creditDecisions.actor, "admin"), eq(backofficeUsers.id, creditDecisions.decidedBy)),
    );
}

type RequestRow = Awaited<ReturnType<typeof requestRows>>[number];

function requestView({ request, agent, ...details }: RequestRow): RequestView {
  return {
    ...details,
    id: request.id,
    agent: { id: agent.id, name: agent.name, mobileMasked: `******${agent.mobile.slice(-4)}` },
    mode: request.mode,
    amount: request.amount,
    utr: request.utr,
    depositDate: request.depositDate,
    branch: request.branch,
    remarks: request.remarks,
    hasSlip: request.slipId !== null,
    state: request.state,
    reason: request.reasonCode ? { code: request.reasonCode } : null,
    decisionStatus: details.decisionStatus ?? "none",
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
    decidedAt: request.decidedAt?.toISOString() ?? null,
  };
}

function cursorCondition(cursor: string) {
  try {
    const [at, id] = requestCursor.parse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
    return sql`(${creditRequests.createdAt}, ${creditRequests.id}) < (${at}::timestamptz, ${id}::uuid)`;
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid cursor", ["cursor"], {
      reason: "STAFF_CREDIT_REQUEST_CURSOR_DECODE_FAILED",
    });
  }
}

async function getRequest(db: CreditDb | CreditTx, id: string) {
  const [row] = await requestRows(db).where(eq(creditRequests.id, id));
  if (!row) throw notFound();
  return { ...requestView(row), geo: row.request.geo };
}

function accountCursorCondition(cursor: string) {
  try {
    const [name, id] = accountCursor.parse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
    return sql`(${creditAccounts.bankName}, ${creditAccounts.id}) > (${name}, ${id}::uuid)`;
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid cursor", ["cursor"], {
      reason: "STAFF_CREDIT_ACCOUNT_CURSOR_DECODE_FAILED",
    });
  }
}

export function createCreditRepository(db: CreditDb, sealer: Pick<Sealer, "unseal">) {
  return {
    async listAccounts({ search, active, cursor, pageSize }: AccountFilters) {
      const pattern = search && `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      const rows = await db
        .select()
        .from(creditAccounts)
        .where(
          and(
            pattern
              ? or(
                  ilike(creditAccounts.bankName, pattern),
                  ilike(creditAccounts.ifsc, pattern),
                  ilike(creditAccounts.accountRef, pattern),
                  ilike(creditAccounts.accountLast4, pattern),
                )
              : undefined,
            active === undefined ? undefined : eq(creditAccounts.active, active === "true"),
            cursor ? accountCursorCondition(cursor) : undefined,
          ),
        )
        .orderBy(asc(creditAccounts.bankName), asc(creditAccounts.id))
        .limit(pageSize + 1);
      const items = rows.slice(0, pageSize);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > pageSize && last
            ? Buffer.from(JSON.stringify([last.bankName, last.id])).toString("base64url")
            : null,
      };
    },
    async createAccount(context: AuditContext, values: AccountInput) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .insert(creditAccounts)
          .values(values)
          .onConflictDoNothing({ target: creditAccounts.accountRef })
          .returning();
        if (!row)
          throw new ApplicationError(
            409,
            "ACCOUNT_REF_EXISTS",
            "Account reference already exists",
            undefined,
            { reason: "STAFF_CREDIT_ACCOUNT_CREATE_REFERENCE_TAKEN" },
          );
        checkDepositAccount(row);
        await appendAudit(tx, context, "credit_account.create", row.id);
        return row;
      });
    },
    async updateAccount(context: AuditContext, id: string, values: AccountPatch) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .update(creditAccounts)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(creditAccounts.id, id))
          .returning();
        if (!row)
          throw new ApplicationError(404, "NOT_FOUND", "Bank account not found", undefined, {
            reason: "STAFF_CREDIT_ACCOUNT_UPDATE_ID_UNKNOWN",
          });
        checkDepositAccount(row);
        await appendAudit(tx, context, "credit_account.update", id);
        return row;
      });
    },
    async listRequests({ from, to, state, agent, cursor }: RequestFilters) {
      const start = new Date(`${from}T00:00:00+05:30`);
      const end = new Date(Date.parse(`${to}T00:00:00+05:30`) + dayMs);
      if (end <= start || end.getTime() - start.getTime() > 31 * dayMs)
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "Select an IST date range of up to 31 days",
          ["from", "to"],
          { reason: "STAFF_CREDIT_REPORT_IST_DATE_WINDOW_INVALID" },
        );
      const rows = await requestRows(db)
        .where(
          and(
            gte(creditRequests.createdAt, start),
            lt(creditRequests.createdAt, end),
            state && eq(creditRequests.state, state),
            agent
              ? or(
                  ilike(agents.name, `%${agent.replace(/[\\%_]/g, "\\$&")}%`),
                  /^\d{10}$/.test(agent) ? eq(agents.mobile, agent) : undefined,
                  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(agent)
                    ? eq(agents.id, agent)
                    : undefined,
                )
              : undefined,
            cursor ? cursorCondition(cursor) : undefined,
          ),
        )
        .orderBy(desc(creditRequests.createdAt), desc(creditRequests.id))
        .limit(pageSize + 1);
      const items = rows.slice(0, pageSize).map(requestView);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > pageSize && last
            ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString("base64url")
            : null,
      };
    },
    getRequest: (id: string) => getRequest(db, id),
    async decide(context: AuditContext, id: string, input: DecisionInput) {
      const reason = input.decision === "reject" ? input.reasonCode : null;
      return db.transaction(async (tx) => {
        // The pending check and enqueue share a statement under the read-only request grant.
        const [inserted] = await tx.execute<{ id: string }>(sql`
          INSERT INTO ${creditDecisions}
            (request_id, actor, decided_by, decision, reason_code, note)
          SELECT ${creditRequests.id}, 'admin', ${context.actor!.id}::uuid,
            ${input.decision}, ${reason}, ${input.note ?? null}
          FROM ${creditRequests}
          WHERE ${creditRequests.id} = ${id} AND ${creditRequests.state} = 'pending'
          ON CONFLICT (request_id) DO NOTHING
          RETURNING id
        `);
        const request = await getRequest(tx, id);
        if (!inserted) {
          if (request.state !== "pending")
            throw new ApplicationError(
              409,
              "NOT_PENDING",
              "Credit request is no longer pending",
              undefined,
              { reason: "STAFF_CREDIT_DECISION_REQUEST_NO_LONGER_PENDING" },
            );
          throw new ApplicationError(
            409,
            "ALREADY_DECIDED",
            "A decision already exists",
            undefined,
            { reason: "STAFF_CREDIT_DECISION_INSERT_CONFLICT" },
          );
        }
        await appendAudit(tx, context, `credit.${input.decision}`, id, reason ?? undefined, {
          amount: request.amount,
          utrMasked: request.utr ? `****${request.utr.slice(-4)}` : null,
        });
        return request;
      });
    },
    async findSlipId(id: string) {
      const [row] = await db
        .select({ id: creditRequests.slipId })
        .from(creditRequests)
        .where(eq(creditRequests.id, id));
      return row?.id;
    },
    async readSlip(context: AuditContext, id: string) {
      const [slip] = await db
        .select({
          contentType: creditSlips.contentType,
          data: creditSlips.data,
          dataEnc: creditSlips.dataEnc,
          sha256: creditSlips.sha256,
          size: creditSlips.size,
        })
        .from(creditSlips)
        .where(eq(creditSlips.id, id));
      if (!slip) return;

      let data: Buffer | null;
      try {
        data =
          slip.dataEnc === null ? slip.data : Buffer.from(sealer.unseal(slip.dataEnc), "base64");
        if (
          !data ||
          data.length !== slip.size ||
          createHash("sha256").update(data).digest("hex") !== slip.sha256
        )
          throw new Error("Slip size or digest mismatch");
      } catch {
        await appendAudit(db, context, "credit.slip_view_failed", id, "integrity_check");
        throw new ApplicationError(
          500,
          "SLIP_INTEGRITY_ERROR",
          "Deposit slip could not be verified",
          undefined,
          { reason: "STAFF_CREDIT_DEPOSIT_SLIP_VERIFICATION_FAILED" },
        );
      }

      await appendAudit(db, context, "credit.slip_view", id);
      return { contentType: slip.contentType, data };
    },
  };
}
