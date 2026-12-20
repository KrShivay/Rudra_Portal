import { and, desc, eq, sql } from "drizzle-orm";
import type { AuditEvent } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { auditLog, supportRemarks, supportTickets } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { seal, unseal } from "../../platform/sealed.js";
import {
  lastSupportTicketPage,
  type SupportTicket,
  type SupportTicketBody,
  type SupportTransaction,
} from "./schemas.js";

const pageSize = 20;
const summary = {
  id: supportTickets.id,
  subjectEnc: supportTickets.subjectEnc,
  status: supportTickets.status,
  serviceCode: supportTickets.serviceCode,
  transactionRef: supportTickets.transactionRef,
  updatedAt: supportTickets.updatedAt,
  createdAt: supportTickets.createdAt,
};

export function createSupportRepository(db: Database["db"], keyring: Parameters<typeof seal>[0]) {
  type Context = Pick<AuditEvent, "requestId" | "ip">;
  const owned = (agentId: string, id: string) =>
    and(eq(supportTickets.agentId, agentId), eq(supportTickets.id, id));

  function toView(
    row: Pick<typeof supportTickets.$inferSelect, keyof typeof summary>,
  ): SupportTicket {
    return {
      reference: row.id,
      subject: unseal(keyring, row.subjectEnc),
      status: row.status,
      serviceCode: row.serviceCode,
      transactionRef: row.transactionRef,
      createdAt: row.createdAt.toISOString(),
      updatedAt: (row.updatedAt ?? row.createdAt).toISOString(),
    };
  }

  async function detail(
    reader: Pick<Database["db"], "select">,
    row: typeof supportTickets.$inferSelect,
  ) {
    const remarks = await reader
      .select()
      .from(supportRemarks)
      .where(eq(supportRemarks.ticketId, row.id))
      .orderBy(supportRemarks.id);
    return {
      ...toView(row),
      description: unseal(keyring, row.descriptionEnc),
      transaction:
        row.serviceCode && row.transactionRef && row.transactionSummary
          ? {
              serviceCode: row.serviceCode,
              transactionRef: row.transactionRef,
              ...row.transactionSummary,
            }
          : null,
      remarks: remarks.map(({ id, authorKind, staffName, textEnc, createdAt }) => ({
        id,
        authorKind,
        staffName,
        text: unseal(keyring, textEnc),
        createdAt: createdAt.toISOString(),
      })),
    };
  }

  return {
    async create(
      agentId: string,
      body: SupportTicketBody,
      context: Context,
      transaction?: SupportTransaction,
    ) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .insert(supportTickets)
          .values({
            agentId,
            subjectEnc: seal(keyring, body.subject),
            descriptionEnc: seal(keyring, body.description),
            ...(transaction && {
              serviceCode: transaction.serviceCode,
              transactionRef: transaction.transactionRef,
              transactionSummary: {
                amount: transaction.amount,
                status: transaction.status,
                createdAt: transaction.createdAt,
              },
            }),
          })
          .returning(summary);
        if (!row) throw new Error("Support ticket insert returned no row");
        await tx.insert(auditLog).values({
          ...context,
          actorId: agentId,
          action: "support.ticket.created",
          target: row.id,
        });
        return toView(row);
      });
    },
    async list(agentId: string, page: number) {
      const rows = await db
        .select(summary)
        .from(supportTickets)
        .where(eq(supportTickets.agentId, agentId))
        .orderBy(desc(supportTickets.createdAt), desc(supportTickets.id))
        .limit(pageSize + 1)
        .offset((page - 1) * pageSize);
      return {
        items: rows.slice(0, pageSize).map(toView),
        hasMore: page < lastSupportTicketPage && rows.length > pageSize,
      };
    },
    async get(agentId: string, id: string) {
      const [row] = await db.select().from(supportTickets).where(owned(agentId, id));
      if (!row)
        throw new ApplicationError(404, "NOT_FOUND", "Support ticket not found", {
          reason: "SUPPORT_TICKET_DETAIL_ID_UNKNOWN",
        });
      return detail(db, row);
    },
    async addRemark(agentId: string, id: string, text: string, context: Context) {
      return db.transaction(async (tx) => {
        // Lock the same ticket row that staff lock before advancing its status.
        const [current] = await tx
          .select({ status: supportTickets.status })
          .from(supportTickets)
          .where(owned(agentId, id))
          .for("update");
        if (!current)
          throw new ApplicationError(404, "NOT_FOUND", "Support ticket not found", {
            reason: "SUPPORT_TICKET_REMARK_ID_UNKNOWN",
          });
        if (current.status === "resolved")
          throw new ApplicationError(409, "SUPPORT_TICKET_RESOLVED", "Ticket is resolved", {
            reason: "SUPPORT_TICKET_REMARK_RESOLVED",
          });
        const [row] = await tx
          .update(supportTickets)
          .set({ updatedAt: sql`clock_timestamp()` })
          .where(owned(agentId, id))
          .returning();
        await tx.insert(supportRemarks).values({
          ticketId: id,
          authorKind: "agent",
          textEnc: seal(keyring, text),
          createdAt: row!.updatedAt!,
        });
        await tx.insert(auditLog).values({
          ...context,
          actorId: agentId,
          action: "support.ticket.remark_added",
          target: id,
        });
        return detail(tx, row!);
      });
    },
  };
}
