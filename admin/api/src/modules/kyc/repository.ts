import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  sql,
  type SQL,
} from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  agentProfiles,
  agents,
  backofficeUsers,
  kycAssignments,
  kycReviews,
  kycSync,
  onboardingBindings,
  salesAssistTickets,
  salesEmployees,
  salesLeads,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { ReviewDetail, ReviewSummary } from "./core-schemas.js";
import {
  localReviewStatus,
  type assistedBySchema,
  type Counts,
  type ReportFilters,
  type QueueSort,
  decodeCursor,
  submissionRange,
} from "./schemas.js";
import type { z } from "zod";

type Db = Database["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Review = typeof kycReviews.$inferSelect;
const officerFields = { id: backofficeUsers.id, name: backofficeUsers.name };
const activeOfficer = and(
  eq(backofficeUsers.role, "kyc_officer"),
  isNull(backofficeUsers.disabledAt),
);
const mine = (id: string) => eq(kycReviews.officerId, id);
const open = eq(kycReviews.status, "pending");
const byId = (id: string) => eq(kycReviews.reviewId, id);

export const noReview = (reason: string) =>
  new ApplicationError(404, "KYC_REVIEW_NOT_FOUND", "Review not found", undefined, { reason });
const closedReview = (reason: string) =>
  new ApplicationError(409, "KYC_REVIEW_CLOSED", "Review is closed", undefined, { reason });
const emptyCounts = (): Counts => ({ PENDING: 0, ASSIGNED: 0, APPROVED: 0, REJECTED: 0 });

export function decisionReasonCodes({ decisionHistory }: ReviewDetail) {
  return [
    ...new Set(
      decisionHistory.flatMap(({ reasonCode, documents }) => [
        ...(reasonCode ? [reasonCode] : []),
        ...documents.flatMap((document) =>
          document.outcome === "rejected" ? [document.reasonCode] : [],
        ),
      ]),
    ),
  ].sort();
}

function projection(summary: ReviewSummary, reasonCodes: string[]) {
  // Explicitly project summary fields, even when the caller passes a Core detail.
  const {
    reviewId,
    agentId,
    agentMobile,
    agentName,
    submittedAt,
    status,
    decidedAt,
    version,
    documentCount,
  } = summary;
  return {
    reviewId,
    agentId,
    agentMobile,
    agentName,
    status,
    version,
    documentCount,
    reasonCodes,
    submittedAt: new Date(submittedAt),
    decidedAt: decidedAt ? new Date(decidedAt) : null,
  };
}

async function persist(tx: Tx, summary: ReviewSummary, reasonCodes: string[]) {
  const values = projection(summary, reasonCodes);
  await tx
    .insert(kycReviews)
    .values(values)
    .onConflictDoUpdate({
      target: kycReviews.reviewId,
      set: values,
      setWhere: lt(kycReviews.version, summary.version),
    });
}

async function assign(
  tx: Tx,
  review: Review,
  officerId: string,
  actorId: string | null,
  reason: string,
) {
  await tx.update(kycReviews).set({ officerId }).where(byId(review.reviewId));
  const [assignment] = await tx
    .insert(kycAssignments)
    .values({
      reviewId: review.reviewId,
      previousOfficerId: review.officerId,
      officerId,
      actorId,
      reason,
    })
    .returning();
  return { ...assignment!, at: assignment!.at.toISOString() };
}

const submittedIn = ({ from, end }: { from: Date; end: Date }) =>
  and(gte(kycReviews.submittedAt, from), lt(kycReviews.submittedAt, end));

function reportWhere(
  filters: ReportFilters & { agentId?: string },
  officerId: string | undefined,
  range: { from: Date; end: Date },
) {
  const statuses = {
    PENDING: and(open, isNull(kycReviews.officerId)),
    ASSIGNED: and(open, isNotNull(kycReviews.officerId)),
    APPROVED: eq(kycReviews.status, "approved"),
    REJECTED: eq(kycReviews.status, "rejected"),
  };
  return and(
    submittedIn(range),
    officerId ? mine(officerId) : undefined,
    filters.status ? statuses[filters.status] : undefined,
    filters.agentId ? eq(kycReviews.agentId, filters.agentId) : undefined,
    filters.agentMobile ? eq(kycReviews.agentMobile, filters.agentMobile) : undefined,
  );
}

function present({
  review,
  officer,
}: {
  review: Review;
  officer: { id: string; name: string } | null;
}) {
  return {
    ...review,
    submittedAt: review.submittedAt.toISOString(),
    decidedAt: review.decidedAt?.toISOString() ?? null,
    status: localReviewStatus(review.status, review.officerId),
    officer,
  };
}

export function createKycRepository(db: Db) {
  const officers = () =>
    db
      .select(officerFields)
      .from(backofficeUsers)
      .where(activeOfficer)
      .orderBy(asc(backofficeUsers.id));
  const current = (id: string) =>
    db
      .select({ officer: officerFields })
      .from(kycReviews)
      .leftJoin(backofficeUsers, eq(backofficeUsers.id, kycReviews.officerId))
      .where(byId(id));

  async function rows(
    where: SQL | undefined,
    limit: number,
    cursor?: ReturnType<typeof decodeCursor>,
    sort: QueueSort = "submitted_desc",
  ) {
    const statusSort = sort.startsWith("status_");
    const ascending = sort.endsWith("_asc");
    const order = ascending ? asc : desc;
    const comparison = ascending ? sql`>` : sql`<`;
    const localStatus = sql`case when ${kycReviews.status} = 'pending' then
      case when ${kycReviews.officerId} is null then 'PENDING' else 'ASSIGNED' end
      else upper(${kycReviews.status}) end`;
    const after = cursor
      ? statusSort
        ? sql`(${localStatus}, ${kycReviews.submittedAt}, ${kycReviews.reviewId}) ${comparison} (${cursor.status}, ${cursor.submittedAt.toISOString()}::timestamptz, ${cursor.reviewId})`
        : sql`(${kycReviews.submittedAt}, ${kycReviews.reviewId}) ${comparison} (${cursor.submittedAt.toISOString()}::timestamptz, ${cursor.reviewId})`
      : undefined;
    const result = await db
      .select({ review: kycReviews, officer: officerFields })
      .from(kycReviews)
      .leftJoin(backofficeUsers, eq(backofficeUsers.id, kycReviews.officerId))
      .where(and(where, after))
      .orderBy(
        ...(statusSort ? [order(localStatus)] : []),
        order(kycReviews.submittedAt),
        order(kycReviews.reviewId),
      )
      .limit(limit);
    return result.map(present);
  }

  async function summaryCounts(where: SQL | undefined) {
    const groups = await db
      .select({
        officer: officerFields,
        status: kycReviews.status,
        total: count(),
      })
      .from(kycReviews)
      .leftJoin(backofficeUsers, eq(backofficeUsers.id, kycReviews.officerId))
      .where(where)
      .groupBy(backofficeUsers.id, backofficeUsers.name, kycReviews.status);
    const totals = emptyCounts();
    const perOfficer = new Map(
      (await officers()).map((officer) => [officer.id, { ...officer, counts: emptyCounts() }]),
    );
    for (const { officer, status, total } of groups) {
      const local = localReviewStatus(status, officer?.id ?? null);
      totals[local] += total;
      if (officer) {
        const entry = perOfficer.get(officer.id) ?? { ...officer, counts: emptyCounts() };
        entry.counts[local] += total;
        perOfficer.set(officer.id, entry);
      }
    }
    return { counts: totals, officers: [...perOfficer.values()] };
  }

  return {
    officers,
    current,
    syncState: async () => (await db.select().from(kycSync).where(eq(kycSync.id, 1)))[0]!,
    projectedVersions: (ids: string[]) =>
      db
        .select({
          reviewId: kycReviews.reviewId,
          version: kycReviews.version,
        })
        .from(kycReviews)
        .where(inArray(kycReviews.reviewId, ids)),
    applyPage(
      state: typeof kycSync.$inferSelect,
      nextCursor: string | null,
      items: {
        summary: ReviewSummary;
        reasonCodes: string[];
      }[],
    ) {
      return db.transaction(async (tx) => {
        // Only one instance can advance this cursor. A failed page can be fetched again.
        const [claimed] = await tx
          .update(kycSync)
          .set({
            cursor: nextCursor,
            revision: state.revision + 1,
          })
          .where(and(eq(kycSync.id, 1), eq(kycSync.revision, state.revision)))
          .returning();
        if (!claimed) return null;
        const active = await tx
          .select(officerFields)
          .from(backofficeUsers)
          .where(activeOfficer)
          .orderBy(asc(backofficeUsers.id))
          .for("share");
        let lastOfficer = claimed.lastOfficerId;
        for (const { summary, reasonCodes } of items) {
          await persist(tx, summary, reasonCodes);
          if (active.length && summary.status === "pending") {
            const [review] = await tx
              .select()
              .from(kycReviews)
              .where(byId(summary.reviewId))
              .for("update");
            if (review?.status !== "pending" || review.officerId) continue;
            const nextOfficer = (
              active.find(({ id }) => lastOfficer === null || id > lastOfficer) ?? active[0]!
            ).id;
            await assign(tx, review, nextOfficer, null, "Automatic assignment");
            lastOfficer = nextOfficer;
          }
        }
        const [updated] = await tx
          .update(kycSync)
          .set({ lastOfficerId: lastOfficer })
          .where(eq(kycSync.id, 1))
          .returning();
        return updated ?? null;
      });
    },
    assignments: async (id: string) =>
      (
        await db
          .select()
          .from(kycAssignments)
          .where(eq(kycAssignments.reviewId, id))
          .orderBy(asc(kycAssignments.id))
      ).map((row) => ({ ...row, at: row.at.toISOString() })),
    async reassign(
      context: AuditContext,
      id: string,
      officerId: string,
      reason: string,
      detail: () => Promise<ReviewDetail>,
    ) {
      return db.transaction(async (tx) => {
        // Serialize against local writes and always ask Core whether this case is still open.
        const [prior] = await tx.select().from(kycReviews).where(byId(id)).for("update");
        const summary = await detail();
        if (summary.status !== "pending" || (prior && prior.status !== "pending"))
          throw closedReview("STAFF_KYC_ASSIGNMENT_SOURCE_OR_PRIOR_REVIEW_CLOSED");
        if (!prior) await persist(tx, summary, []);
        const [review] = await tx.select().from(kycReviews).where(byId(id)).for("update");
        if (!review || review.status !== "pending")
          throw closedReview("STAFF_KYC_ASSIGNMENT_LOCKED_REVIEW_NOT_PENDING");
        if (review.officerId === officerId)
          throw new ApplicationError(
            409,
            "KYC_OFFICER_UNCHANGED",
            "Review is already assigned to this officer",
            undefined,
            { reason: "STAFF_KYC_ASSIGNMENT_OFFICER_UNCHANGED" },
          );
        const [officer] = await tx
          .select(officerFields)
          .from(backofficeUsers)
          .where(and(eq(backofficeUsers.id, officerId), activeOfficer))
          .for("share");
        if (!officer)
          throw new ApplicationError(
            422,
            "KYC_OFFICER_UNAVAILABLE",
            "Choose an active KYC officer",
            ["officerId"],
            { reason: "STAFF_KYC_ASSIGNMENT_OFFICER_NOT_ACTIVE" },
          );
        const assignment = await assign(tx, review, officerId, context.actor!.id, reason);
        await appendAudit(tx, context, "kyc.review.reassigned", id);
        return { officer, assignment };
      });
    },
    async write<T>(
      context: AuditContext,
      id: string,
      action: "decided" | "classified",
      apply: (tx: Tx, review?: Review) => Promise<T>,
      audit: { target: string; reason: string },
    ) {
      // Commit the attempt before calling Core so an ambiguous upstream result still has an audit trail.
      await appendAudit(db, context, `kyc.review.${action}.requested`, audit.target, audit.reason);
      return db.transaction(async (tx) => {
        const [review] = await tx.select().from(kycReviews).where(byId(id)).for("update");
        const result = await apply(tx, review);
        await appendAudit(tx, context, `kyc.review.${action}`, audit.target, audit.reason);
        return result;
      });
    },
    persist,
    updateOpenVersion: (tx: Tx, id: string, version: number) =>
      tx
        .update(kycReviews)
        .set({ version })
        .where(and(byId(id), open, lt(kycReviews.version, version))),
    queue: (
      id: string,
      limit: number,
      filter: {
        reference?: string;
        agentMobile?: string;
        agentId?: string;
        actionable: boolean;
        sort?: QueueSort;
      },
      cursor?: ReturnType<typeof decodeCursor>,
    ) =>
      rows(
        and(
          filter.actionable ? open : undefined,
          mine(id),
          filter.reference
            ? sql`starts_with(${kycReviews.reviewId}, ${filter.reference})`
            : undefined,
          filter.agentId ? eq(kycReviews.agentId, filter.agentId) : undefined,
          filter.agentMobile ? eq(kycReviews.agentMobile, filter.agentMobile) : undefined,
        ),
        limit,
        cursor,
        filter.sort,
      ),
    async assignedElsewhere(reviewId: string, officerId: string) {
      const [match] = await db
        .select({ officerId: kycReviews.officerId })
        .from(kycReviews)
        .where(byId(reviewId));
      return Boolean(match?.officerId && match.officerId !== officerId);
    },
    openCases: (
      limit: number,
      filter: { officerId?: string; unassigned?: boolean; sort?: QueueSort },
      cursor?: ReturnType<typeof decodeCursor>,
    ) =>
      rows(
        and(
          open,
          filter.unassigned
            ? isNull(kycReviews.officerId)
            : filter.officerId
              ? eq(kycReviews.officerId, filter.officerId)
              : undefined,
        ),
        limit,
        cursor,
        filter.sort,
      ),
    queueCounts: async (id: string) => (await summaryCounts(mine(id))).counts,
    report: (
      filters: ReportFilters & { agentId?: string },
      id: string | undefined,
      range: { from: Date; end: Date },
      limit: number,
      cursor?: ReturnType<typeof decodeCursor>,
    ) => rows(reportWhere(filters, id, range), limit, cursor),
    dashboard: (range: ReturnType<typeof submissionRange>) => summaryCounts(submittedIn(range)),
    async agentProfile(mobile: string) {
      const [agent] = await db
        .select({
          id: agents.id,
          agentCode: agents.agentCode,
          mobile: agents.mobile,
          name: agents.name,
          role: agents.role,
          status: agents.status,
          business: {
            name: agentProfiles.businessName,
            pinCode: agentProfiles.pinCode,
            postOffice: agentProfiles.postOffice,
            district: agentProfiles.district,
            state: agentProfiles.state,
          },
        })
        .from(agents)
        .leftJoin(agentProfiles, eq(agentProfiles.agentId, agents.id))
        .where(eq(agents.mobile, mobile));
      if (!agent)
        throw new ApplicationError(404, "NOT_FOUND", "Agent not found", undefined, {
          reason: "STAFF_KYC_AGENT_MOBILE_LOOKUP_EMPTY",
        });
      return { ...agent, agentCode: agent.agentCode.toString() };
    },
    async agentByCode(agentCode: bigint) {
      const [agent] = await db
        .select({ id: agents.id, mobile: agents.mobile, agentCode: agents.agentCode })
        .from(agents)
        .where(eq(agents.agentCode, agentCode));
      return agent ? { ...agent, agentCode: agent.agentCode.toString() } : undefined;
    },
    async agentProfileByCode(agentCode: bigint) {
      const [agent] = await db
        .select({
          id: agents.id,
          agentCode: agents.agentCode,
          mobile: agents.mobile,
          name: agents.name,
          role: agents.role,
          status: agents.status,
          business: {
            name: agentProfiles.businessName,
            pinCode: agentProfiles.pinCode,
            postOffice: agentProfiles.postOffice,
            district: agentProfiles.district,
            state: agentProfiles.state,
          },
        })
        .from(agents)
        .leftJoin(agentProfiles, eq(agentProfiles.agentId, agents.id))
        .where(eq(agents.agentCode, agentCode));
      if (!agent)
        throw new ApplicationError(404, "NOT_FOUND", "Agent not found", undefined, {
          reason: "STAFF_KYC_AGENT_CODE_LOOKUP_EMPTY",
        });
      return { ...agent, agentCode: agent.agentCode.toString() };
    },
    auditExport: (context: AuditContext) => appendAudit(db, context, "kyc.report.exported"),
    auditDocument: (context: AuditContext, id: string) =>
      appendAudit(db, context, "kyc.document.viewed", id),
    async resolveAssistedBy(assistedByRef: string): Promise<z.infer<typeof assistedBySchema>> {
      const [binding] = await db
        .select({
          assistLeadId: onboardingBindings.assistLeadId,
          assistEmployeeId: onboardingBindings.assistEmployeeId,
          assistTicketId: onboardingBindings.assistTicketId,
        })
        .from(onboardingBindings)
        .where(eq(onboardingBindings.assistedByRef, assistedByRef))
        .limit(1);
      if (!binding?.assistLeadId || !binding.assistEmployeeId) {
        return { status: "unknown" };
      }

      const [lead] = await db
        .select({ id: salesLeads.id, createdAt: salesLeads.createdAt })
        .from(salesLeads)
        .where(eq(salesLeads.id, binding.assistLeadId))
        .limit(1);
      const [employee] = await db
        .select({
          id: salesEmployees.id,
          employeeCode: salesEmployees.employeeCode,
          employeeName: salesEmployees.fullName,
          employeeStatus: salesEmployees.status,
          managerId: salesEmployees.managerId,
        })
        .from(salesEmployees)
        .where(eq(salesEmployees.id, binding.assistEmployeeId))
        .limit(1);
      if (!lead || !employee) {
        return { status: "unknown" };
      }

      let earlierIds: string[] = [];
      if (binding.assistTicketId) {
        const [currentTicket] = await db
          .select({ createdAt: salesAssistTickets.createdAt })
          .from(salesAssistTickets)
          .where(eq(salesAssistTickets.id, binding.assistTicketId))
          .limit(1);
        if (currentTicket) {
          const earlierRows = await db
            .selectDistinct({ assistEmployeeId: onboardingBindings.assistEmployeeId })
            .from(onboardingBindings)
            .innerJoin(
              salesAssistTickets,
              eq(salesAssistTickets.id, onboardingBindings.assistTicketId),
            )
            .where(
              and(
                eq(onboardingBindings.assistLeadId, binding.assistLeadId),
                isNotNull(onboardingBindings.assistEmployeeId),
                ne(onboardingBindings.assistEmployeeId, binding.assistEmployeeId),
                lt(salesAssistTickets.createdAt, currentTicket.createdAt),
              ),
            );
          earlierIds = earlierRows
            .map((r) => r.assistEmployeeId)
            .filter((id): id is string => Boolean(id));
        }
      }
      const earlierEmployees = earlierIds.length
        ? await db
            .select({
              id: salesEmployees.id,
              employeeCode: salesEmployees.employeeCode,
              employeeName: salesEmployees.fullName,
              employeeStatus: salesEmployees.status,
              managerId: salesEmployees.managerId,
            })
            .from(salesEmployees)
            .where(inArray(salesEmployees.id, earlierIds))
            .orderBy(asc(salesEmployees.employeeCode))
        : [];

      const managerIds = [
        ...new Set(
          [employee.managerId, ...earlierEmployees.map((e) => e.managerId)].filter(
            (id): id is string => Boolean(id),
          ),
        ),
      ];
      const managers = managerIds.length
        ? await db
            .select({ id: salesEmployees.id, fullName: salesEmployees.fullName })
            .from(salesEmployees)
            .where(inArray(salesEmployees.id, managerIds))
        : [];
      const managerNameById = new Map(managers.map((m) => [m.id, m.fullName]));

      return {
        status: "resolved",
        employeeCode: employee.employeeCode,
        employeeName: employee.employeeName,
        employeeStatus: employee.employeeStatus,
        managerName: employee.managerId ? (managerNameById.get(employee.managerId) ?? null) : null,
        leadId: lead.id,
        leadCreatedAt: lead.createdAt.toISOString(),
        earlierHelpers: earlierEmployees.map((h) => ({
          employeeCode: h.employeeCode,
          employeeName: h.employeeName,
          employeeStatus: h.employeeStatus,
          managerName: h.managerId ? (managerNameById.get(h.managerId) ?? null) : null,
        })),
      };
    },
  };
}
