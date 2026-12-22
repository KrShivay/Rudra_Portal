import { and, desc, eq, gte, ilike, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { agents, auditLog, supportRemarks, supportTickets } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { Sealer } from "../../platform/sealed.js";
import { appDevices } from "../agents/app-device-schema.js";
import { pageSize, type StatusInput, type TicketFilters } from "./schemas.js";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const dayMs = 86_400_000;
const notFound = (reason: string) =>
  new ApplicationError(404, "NOT_FOUND", "Support ticket not found", undefined, { reason });
const columns = {
  id: supportTickets.id,
  subjectEnc: supportTickets.subjectEnc,
  descriptionEnc: supportTickets.descriptionEnc,
  status: supportTickets.status,
  serviceCode: supportTickets.serviceCode,
  transactionRef: supportTickets.transactionRef,
  transaction: supportTickets.transactionSummary,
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
    serviceCode: row.serviceCode,
    transactionRef: row.transactionRef,
    createdAt: row.createdAt.toISOString(),
  });
  async function get(id: string) {
    const [row] = await select().where(eq(supportTickets.id, id));
    if (!row) throw notFound("STAFF_SUPPORT_TICKET_DETAIL_ID_UNKNOWN");
    const remarks = await db
      .select()
      .from(supportRemarks)
      .where(eq(supportRemarks.ticketId, id))
      .orderBy(supportRemarks.id);
    return {
      ...summary(row),
      description: sealer.unseal(row.descriptionEnc),
      transaction: row.transaction,
      remarks: remarks.map(({ id, authorKind, staffName, textEnc, createdAt }) => ({
        id,
        authorKind,
        staffName,
        text: sealer.unseal(textEnc),
        createdAt: createdAt.toISOString(),
      })),
    };
  }

  return {
    async list({ status, agent, from, to, page }: TicketFilters) {
      const start = from ? new Date(`${from}T00:00:00+05:30`) : undefined;
      const end = to ? new Date(Date.parse(`${to}T00:00:00+05:30`) + dayMs) : undefined;
      if (start && end && end <= start)
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "Select a valid date range",
          ["from", "to"],
          { reason: "STAFF_SUPPORT_TICKET_DATE_WINDOW_REVERSED" },
        );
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
    async update(
      context: AuditContext,
      id: string,
      input: Partial<StatusInput>,
      staffName: string,
    ) {
      await db.transaction(async (tx) => {
        const [current] = await tx
          .select({ status: supportTickets.status })
          .from(supportTickets)
          .where(eq(supportTickets.id, id))
          .for("update");
        if (!current) throw notFound("STAFF_SUPPORT_TICKET_STATUS_CHANGE_ID_UNKNOWN");
        if (input.status && !(next[current.status] as readonly string[]).includes(input.status))
          throw new ApplicationError(
            409,
            "INVALID_TRANSITION",
            "Ticket cannot move to this status",
            undefined,
            { reason: "STAFF_SUPPORT_TICKET_STATUS_CHANGE_DISALLOWED" },
          );
        const [row] = await tx
          .update(supportTickets)
          .set({ status: input.status, updatedAt: sql`clock_timestamp()` })
          .where(eq(supportTickets.id, id))
          .returning({ updatedAt: supportTickets.updatedAt });
        if (input.remark) {
          await tx.insert(supportRemarks).values({
            ticketId: id,
            authorKind: "staff",
            staffName,
            textEnc: sealer.seal(input.remark),
            createdAt: row!.updatedAt!,
          });
          await appendAudit(tx, context, "support.ticket.remark_added", id);
        }
        if (input.status) await appendAudit(tx, context, `support.ticket.${input.status}`, id);
      });
      return get(id);
    },
    async lookupRequest(context: AuditContext, requestId: string) {
      const rows = await db
        .select({
          id: auditLog.id,
          actorId: auditLog.actorId,
          action: auditLog.action,
          target: auditLog.target,
          requestId: auditLog.requestId,
          meta: auditLog.meta,
          geo: auditLog.geo,
          at: auditLog.at,
        })
        .from(auditLog)
        .where(eq(auditLog.requestId, requestId))
        .orderBy(desc(auditLog.at))
        .limit(100);

      const agentCandidates = new Set<string>();
      for (const row of rows) {
        if (row.actorId && uuidPattern.test(row.actorId)) agentCandidates.add(row.actorId);
        if (row.target && uuidPattern.test(row.target)) agentCandidates.add(row.target);
        const metaAgentId = row.meta?.agentId;
        if (typeof metaAgentId === "string" && uuidPattern.test(metaAgentId)) {
          agentCandidates.add(metaAgentId);
        }
      }

      const revocations =
        agentCandidates.size > 0
          ? await db
              .select({
                id: appDevices.id,
                agentId: appDevices.agentId,
                model: appDevices.model,
                appVersion: appDevices.appVersion,
                status: appDevices.status,
                boundAt: appDevices.boundAt,
                lastSeenAt: appDevices.lastSeenAt,
                revokedAt: appDevices.revokedAt,
                revokedReason: appDevices.revokedReason,
              })
              .from(appDevices)
              .where(
                and(
                  inArray(appDevices.agentId, [...agentCandidates]),
                  isNotNull(appDevices.revokedAt),
                ),
              )
              .orderBy(desc(appDevices.revokedAt))
              .limit(20)
          : [];

      await appendAudit(db, context, "support.request_lookup", requestId);

      return {
        requestId,
        auditEvents: rows.map((row) => ({
          id: row.id,
          actorId: row.actorId,
          action: row.action,
          target: row.target,
          requestId: row.requestId,
          meta: row.meta,
          geo: row.geo,
          at: row.at.toISOString(),
        })),
        recentDeviceRevocations: revocations.map((row) => ({
          id: row.id,
          agentId: row.agentId,
          model: row.model,
          appVersion: row.appVersion,
          status: row.status,
          boundAt: row.boundAt.toISOString(),
          lastSeenAt: row.lastSeenAt.toISOString(),
          revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
          revokedReason: row.revokedReason,
        })),
      };
    },
  };
}
