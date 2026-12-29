import { and, asc, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import {
  agents,
  salesEmployees,
  salesLeadEvents,
  salesLeads,
  salesVisits,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import type { AuditWriter } from "../auth/service.js";
import { sdkOptionItems } from "../sdk/schema.js";
import type { LeadStatus } from "./leads-status.js";
import { canRecordVisitForSubject } from "./visits.js";
import { ownLineEmployeePredicate, visibleEmployeePredicate } from "./visibility.js";

const LEAD_OPTION_LIST_KEYS = [
  "businessTypeData",
  "businessPotentialData",
  "businessUpsellingData",
] as const;

function maskMobile(mobile: string): string {
  return `******${mobile.slice(-4)}`;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function istDayRange(dateStr: string): { start: Date; end: Date } {
  const startMs = Date.parse(`${dateStr}T00:00:00+05:30`);
  return { start: new Date(startMs), end: new Date(startMs + 24 * 60 * 60 * 1000) };
}

function encodeCursor(approvedAt: Date, leadId: string): string {
  return Buffer.from(JSON.stringify([approvedAt.toISOString(), leadId]), "utf8").toString(
    "base64url",
  );
}

function decodeCursor(raw: string): { approvedAt: Date; leadId: string } {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== 2) throw new Error("bad_shape");
    const [ts, id] = parsed;
    if (typeof ts !== "string" || typeof id !== "string") throw new Error("bad_types");
    const date = new Date(ts);
    if (Number.isNaN(date.getTime()) || !/^[0-9a-f-]{36}$/i.test(id)) {
      throw new Error("bad_values");
    }
    return { approvedAt: date, leadId: id };
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid paging cursor", {
      reason: "SALES_JOINER_CURSOR_INVALID",
      fieldErrors: { cursor: "FIELD_JOINER_CURSOR" },
    });
  }
}

/** Whole milliseconds, like the paging cursor: agents created at the same moment must not be skipped. */
const approvedAtColumn = () =>
  sql<Date>`date_trunc('milliseconds', COALESCE(${agents.createdAt}, ${salesLeads.updatedAt}))`;

function toJoinerAgentStatus(status: string | null | undefined): "active" | "blocked" {
  return status === "suspended" || status === "closed" ? "blocked" : "active";
}

export interface JoinerQueryInput {
  ownerId?: string;
  fromDate?: string;
  toDate?: string;
  cursor?: string;
  limit: number;
  query?: string;
}

export function createSalesJoinersService(deps: {
  db: Database["db"] | undefined;
  audit: AuditWriter;
}) {
  const { db: maybeDb, audit } = deps;
  const requireDb = () => {
    if (!maybeDb) {
      throw new ApplicationError(503, "NOT_READY", "Sales database unavailable", {
        reason: "SALES_JOINERS_DATABASE_MISSING",
      });
    }
    return maybeDb;
  };

  async function queryJoiners(
    viewerEmployeeId: string,
    input: JoinerQueryInput,
    ctx: { requestId: string; ip: string; action: "sales.joiner.list" | "sales.joiner.search" },
  ) {
    const db = requireDb();

    if (input.ownerId) {
      const [visibleOwner] = await db
        .select({ id: salesEmployees.id })
        .from(salesEmployees)
        .where(
          and(
            eq(salesEmployees.id, input.ownerId),
            visibleEmployeePredicate(salesEmployees.id, viewerEmployeeId),
          ),
        )
        .limit(1);
      if (!visibleOwner) {
        throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid owner filter", {
          reason: "SALES_JOINER_OWNER_INVALID",
          fieldErrors: { ownerId: "FIELD_JOINER_OWNER" },
        });
      }
    }

    const approvedAt = approvedAtColumn();
    const conditions = [
      visibleEmployeePredicate(salesLeads.ownerEmployeeId, viewerEmployeeId),
      eq(salesLeads.status, "approved"),
      isNotNull(salesLeads.agentId),
    ];

    if (input.ownerId) {
      conditions.push(eq(salesLeads.ownerEmployeeId, input.ownerId));
    }
    if (input.fromDate) {
      conditions.push(
        sql`${approvedAt} >= ${istDayRange(input.fromDate).start.toISOString()}::timestamptz`,
      );
    }
    if (input.toDate) {
      conditions.push(
        sql`${approvedAt} < ${istDayRange(input.toDate).end.toISOString()}::timestamptz`,
      );
    }
    if (input.query?.trim()) {
      const q = input.query.trim();
      const pattern = `%${escapeLike(q)}%`;
      const searchConds = [
        sql`${salesLeads.customerName} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${salesLeads.shopName} ILIKE ${pattern} ESCAPE '\\'`,
        sql`CAST(${agents.agentCode} AS TEXT) ILIKE ${pattern} ESCAPE '\\'`,
      ];
      if (/^[6-9]\d{9}$/.test(q)) {
        searchConds.push(eq(salesLeads.rmn, q));
      }
      conditions.push(or(...searchConds)!);
    }
    if (input.cursor) {
      const decoded = decodeCursor(input.cursor);
      conditions.push(
        sql`(${approvedAt}, ${salesLeads.id}) < (${decoded.approvedAt.toISOString()}::timestamptz, ${decoded.leadId}::uuid)`,
      );
    }

    const rows = await db
      .select({
        lead: salesLeads,
        ownerName: salesEmployees.fullName,
        ownerEmployeeCode: salesEmployees.employeeCode,
        agentCode: agents.agentCode,
        agentStatus: agents.status,
        approvedAt,
      })
      .from(salesLeads)
      .innerJoin(salesEmployees, eq(salesEmployees.id, salesLeads.ownerEmployeeId))
      .leftJoin(agents, eq(agents.id, salesLeads.agentId))
      .where(and(...conditions))
      .orderBy(desc(approvedAt), desc(salesLeads.id))
      .limit(input.limit + 1);

    const hasMore = rows.length > input.limit;
    const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
    const pageAgentIds = pageRows.map((r) => r.lead.agentId!).filter(Boolean);

    // A visit made while the joiner was still a lead counts too.
    const lastVisitMap = new Map<string, number>();
    if (pageAgentIds.length > 0) {
      const visitRows = await db
        .select({
          subjectId: salesVisits.subjectId,
          lastVisitAt: sql<Date>`MAX(${salesVisits.createdAt})`,
        })
        .from(salesVisits)
        .where(
          or(
            and(
              eq(salesVisits.subjectType, "joiner"),
              inArray(salesVisits.subjectId, pageAgentIds),
            ),
            and(
              eq(salesVisits.subjectType, "lead"),
              inArray(
                salesVisits.subjectId,
                pageRows.map((r) => r.lead.id),
              ),
            ),
          ),
        )
        .groupBy(salesVisits.subjectId);

      for (const vr of visitRows) {
        lastVisitMap.set(vr.subjectId, new Date(vr.lastVisitAt).getTime());
      }
    }

    const lastRow = pageRows.at(-1);
    const nextCursor =
      hasMore && lastRow ? encodeCursor(new Date(lastRow.approvedAt), lastRow.lead.id) : null;

    await audit({
      requestId: ctx.requestId,
      ip: ctx.ip,
      actorId: viewerEmployeeId,
      action: ctx.action,
      meta: {
        returned: pageRows.length,
        hasMore,
        hasOwnerFilter: Boolean(input.ownerId),
        hasDateFilter: Boolean(input.fromDate || input.toDate),
      },
    });

    return {
      limit: input.limit,
      nextCursor,
      items: pageRows.map((r) => {
        const agentId = r.lead.agentId!;
        const lastVisit = Math.max(
          lastVisitMap.get(agentId) ?? 0,
          lastVisitMap.get(r.lead.id) ?? 0,
        );
        return {
          agentId,
          agentCode: r.agentCode !== null && r.agentCode !== undefined ? String(r.agentCode) : null,
          leadId: r.lead.id,
          customerName: r.lead.customerName,
          shopName: r.lead.shopName,
          rmnMasked: maskMobile(r.lead.rmn),
          ownerEmployeeId: r.lead.ownerEmployeeId,
          ownerName: r.ownerName,
          ownerEmployeeCode: r.ownerEmployeeCode,
          approvedAt: new Date(r.approvedAt).toISOString(),
          agentStatus: toJoinerAgentStatus(r.agentStatus),
          lastVisitAt: lastVisit ? new Date(lastVisit).toISOString() : null,
        };
      }),
    };
  }

  async function getJoinerDetail(
    actor: { employeeId: string; permissions: readonly string[] },
    agentId: string,
    language: MessageLanguage,
    ctx: { requestId: string; ip: string },
  ) {
    const db = requireDb();
    const approvedAt = approvedAtColumn();

    const [row] = await db
      .select({
        lead: salesLeads,
        ownerName: salesEmployees.fullName,
        ownerEmployeeCode: salesEmployees.employeeCode,
        agentCode: agents.agentCode,
        agentStatus: agents.status,
        approvedAt,
        inOwnLine: ownLineEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
      })
      .from(salesLeads)
      .innerJoin(salesEmployees, eq(salesEmployees.id, salesLeads.ownerEmployeeId))
      .leftJoin(agents, eq(agents.id, salesLeads.agentId))
      .where(
        and(
          eq(salesLeads.agentId, agentId),
          eq(salesLeads.status, "approved"),
          visibleEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
        ),
      )
      .limit(1);

    if (!row) {
      throw new ApplicationError(404, "SALES_JOINER_NOT_FOUND", "Joiner not found", {
        reason: "SALES_JOINER_HIDDEN_OR_UNKNOWN",
      });
    }

    const [events, optionRows, lastVisitRows] = await Promise.all([
      db
        .select()
        .from(salesLeadEvents)
        .where(eq(salesLeadEvents.leadId, row.lead.id))
        .orderBy(asc(salesLeadEvents.createdAt), asc(salesLeadEvents.id)),
      db
        .select({
          listKey: sdkOptionItems.listKey,
          value: sdkOptionItems.value,
          labelEn: sdkOptionItems.labelEn,
          labelHi: sdkOptionItems.labelHi,
        })
        .from(sdkOptionItems)
        .where(inArray(sdkOptionItems.listKey, [...LEAD_OPTION_LIST_KEYS])),
      db
        .select({ lastVisitAt: sql<Date | null>`MAX(${salesVisits.createdAt})` })
        .from(salesVisits)
        .where(
          or(
            and(eq(salesVisits.subjectType, "joiner"), eq(salesVisits.subjectId, agentId)),
            and(eq(salesVisits.subjectType, "lead"), eq(salesVisits.subjectId, row.lead.id)),
          ),
        ),
    ]);

    const labelFor = (listKey: (typeof LEAD_OPTION_LIST_KEYS)[number], value: string): string => {
      const match = optionRows.find((r) => r.listKey === listKey && r.value === value);
      if (!match) return value;
      return language === "hi" && match.labelHi ? match.labelHi : match.labelEn;
    };

    const lead = row.lead;
    const lastVisitRaw = lastVisitRows[0]?.lastVisitAt;

    await audit({
      requestId: ctx.requestId,
      ip: ctx.ip,
      actorId: actor.employeeId,
      action: "sales.joiner.detail",
      meta: { agentId, leadId: lead.id },
    });

    return {
      agentId,
      agentCode:
        row.agentCode !== null && row.agentCode !== undefined ? String(row.agentCode) : null,
      leadId: lead.id,
      customerType: lead.customerType,
      outcome: lead.outcome,
      status: lead.status as LeadStatus,
      customerName: lead.customerName,
      shopName: lead.shopName,
      rmn: lead.rmn,
      rmnMasked: maskMobile(lead.rmn),
      shopPhotoFileId: lead.shopPhotoFileId,
      latitude: lead.latitude,
      longitude: lead.longitude,
      accuracyM: lead.accuracyM,
      locationFixAt: lead.locationFixAt.toISOString(),
      shopAddress: lead.shopAddress,
      pincode: lead.pincode,
      city: lead.city,
      district: lead.district,
      state: lead.state,
      businessType: lead.businessType,
      businessTypeLabel: labelFor("businessTypeData", lead.businessType),
      businessPotential: lead.businessPotential,
      businessPotentialLabel: labelFor("businessPotentialData", lead.businessPotential),
      remarks: lead.remarks,
      nextVisitAt: lead.nextVisitAt?.toISOString() ?? null,
      email: lead.email,
      alternateMobile: lead.alternateMobile,
      alternateMobileMasked: lead.alternateMobile ? maskMobile(lead.alternateMobile) : null,
      productsInterested: lead.productsInterested,
      productsInterestedLabels: lead.productsInterested.map((v) =>
        labelFor("businessUpsellingData", v),
      ),
      competitor: lead.competitor,
      ownerEmployeeId: lead.ownerEmployeeId,
      ownerName: row.ownerName,
      ownerEmployeeCode: row.ownerEmployeeCode,
      createdByEmployeeId: lead.createdByEmployeeId,
      applicationId: lead.applicationId,
      formSubmittedAt: lead.formSubmittedAt.toISOString(),
      kycSubmittedAt: lead.kycSubmittedAt?.toISOString() ?? null,
      approvedAt: new Date(row.approvedAt).toISOString(),
      agentStatus: toJoinerAgentStatus(row.agentStatus),
      lastVisitAt: lastVisitRaw ? new Date(lastVisitRaw).toISOString() : null,
      canRecordVisit: canRecordVisitForSubject({
        subjectType: "joiner",
        permissions: actor.permissions,
        inOwnLine: row.inOwnLine,
        leadStatus: lead.status,
        agentId: lead.agentId,
      }),
      version: lead.version,
      createdAt: lead.createdAt.toISOString(),
      updatedAt: lead.updatedAt.toISOString(),
      events: events.map((ev) => ({
        id: ev.id,
        eventType: ev.eventType,
        actorType: ev.actorType,
        actorEmployeeId: ev.actorEmployeeId,
        actorAdminId: ev.actorAdminId,
        fromStatus: ev.fromStatus,
        toStatus: ev.toStatus,
        fromOwnerId: ev.fromOwnerId,
        toOwnerId: ev.toOwnerId,
        changes: ev.changes,
        remark: ev.remark,
        createdAt: ev.createdAt.toISOString(),
      })),
    };
  }

  return {
    queryJoiners,
    getJoinerDetail,
  };
}
