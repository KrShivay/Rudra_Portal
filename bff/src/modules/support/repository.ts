import { desc, eq } from "drizzle-orm";
import type { AuditEvent } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { auditLog, supportTickets } from "../../platform/db-schema.js";
import { seal, unseal } from "../../platform/sealed.js";
import { lastSupportTicketPage, type SupportTicket, type SupportTicketBody } from "./schemas.js";

const pageSize = 20;
const summary = {
  id: supportTickets.id,
  subjectEnc: supportTickets.subjectEnc,
  status: supportTickets.status,
  replyEnc: supportTickets.replyEnc,
  repliedAt: supportTickets.repliedAt,
  createdAt: supportTickets.createdAt,
};

export function createSupportRepository(db: Database["db"], keyring: Parameters<typeof seal>[0]) {
  function toView(
    row: Pick<typeof supportTickets.$inferSelect, keyof typeof summary>,
  ): SupportTicket {
    return {
      reference: row.id,
      subject: unseal(keyring, row.subjectEnc),
      status: row.status,
      reply: row.replyEnc === null ? null : unseal(keyring, row.replyEnc),
      createdAt: row.createdAt.toISOString(),
      updatedAt: (row.repliedAt ?? row.createdAt).toISOString(),
    };
  }

  return {
    async create(
      agentId: string,
      body: SupportTicketBody,
      context: Pick<AuditEvent, "requestId" | "ip">,
    ) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .insert(supportTickets)
          .values({
            agentId,
            subjectEnc: seal(keyring, body.subject),
            descriptionEnc: seal(keyring, body.description),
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
  };
}
