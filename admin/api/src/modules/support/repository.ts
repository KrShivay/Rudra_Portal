import { and, desc, eq, gte, ilike, lt, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { agents, supportTickets } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { Sealer } from "../../platform/sealed.js";
import { pageSize, type StatusInput, type TicketFilters } from "./schemas.js";

const dayMs = 86_400_000;
const notFound = () => new ApplicationError(404, "NOT_FOUND", "Support ticket not found");
const columns = {
  id: supportTickets.id,
  subjectEnc: supportTickets.subjectEnc,
  descriptionEnc: supportTickets.descriptionEnc,
  status: supportTickets.status,
  replyEnc: supportTickets.replyEnc,
  repliedAt: supportTickets.repliedAt,
  createdAt: supportTickets.createdAt,
  agentId: agents.id,
  agentName: agents.name,
  agentMobile: agents.mobile,
};
const next = { open: ["in_review", "resolved"], in_review: ["resolved"], resolved: [] } as const;

export function createSupportRepository(db: Database["db"], sealer: Sealer) {
  const select = () =>
    db
      .select(columns)
      .from(supportTickets)
      .innerJoin(agents, eq(agents.id, supportTickets.agentId));
  type Row = Awaited<ReturnType<ReturnType<typeof select>["limit"]>>[number];
  const summary = (row: Row) => ({
    id: row.id,
    agent: {
      id: row.agentId,
      name: row.agentName,
      mobileMasked: `******${row.agentMobile.slice(-4)}`,
    },
    subject: sealer.unseal(row.subjectEnc),
    status: row.status,
    hasReply: row.replyEnc !== null,
    createdAt: row.createdAt.toISOString(),
  });
  async function get(id: string) {
    const [row] = await select().where(eq(supportTickets.id, id));
    if (!row) throw notFound();
    return {
      ...summary(row),
      description: sealer.unseal(row.descriptionEnc),
      reply: row.replyEnc === null ? null : sealer.unseal(row.replyEnc),
      repliedAt: row.repliedAt?.toISOString() ?? null,
    };
  }

  return {
    async list({ status, agent, from, to, page }: TicketFilters) {
      const start = from ? new Date(`${from}T00:00:00+05:30`) : undefined;
      const end = to ? new Date(Date.parse(`${to}T00:00:00+05:30`) + dayMs) : undefined;
      if (start && end && end <= start)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Select a valid date range", [
          "from",
          "to",
        ]);
      const rows = await select()
        .where(
          and(
            status && eq(supportTickets.status, status),
            start && gte(supportTickets.createdAt, start),
            end && lt(supportTickets.createdAt, end),
            agent
              ? or(
                  ilike(agents.name, `%${agent.replace(/[\\%_]/g, "\\$&")}%`),
                  /^\d{10}$/.test(agent) ? eq(agents.mobile, agent) : undefined,
                  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(agent)
                    ? eq(agents.id, agent)
                    : undefined,
                )
              : undefined,
          ),
        )
        .orderBy(desc(supportTickets.createdAt), desc(supportTickets.id))
        .limit(pageSize + 1)
        .offset((page - 1) * pageSize);
      return { items: rows.slice(0, pageSize).map(summary), hasMore: rows.length > pageSize };
    },
    get,
    update: (context: AuditContext, id: string, input: StatusInput) =>
      db
        .transaction(async (tx) => {
          const [current] = await tx
            .select({ status: supportTickets.status })
            .from(supportTickets)
            .where(eq(supportTickets.id, id))
            .for("update");
          if (!current) throw notFound();
          if (!(next[current.status] as readonly string[]).includes(input.status))
            throw new ApplicationError(
              409,
              "INVALID_TRANSITION",
              "Ticket cannot move to this status",
            );
          await tx
            .update(supportTickets)
            .set({
              status: input.status,
              ...(input.reply && {
                replyEnc: sealer.seal(input.reply),
                repliedAt: sql`now()`,
              }),
            })
            .where(eq(supportTickets.id, id));
          await appendAudit(tx, context, `support.ticket.${input.status}`, id, undefined);
        })
        .then(() => get(id)),
  };
}
