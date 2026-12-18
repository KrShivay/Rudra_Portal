import { and, asc, eq } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { agentIibfCertificates as certificates, agents } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { pageSize, type CertificateFilters, type DecisionInput } from "./schemas.js";

const notFound = (reason: string) =>
  new ApplicationError(404, "NOT_FOUND", "Certificate not found", undefined, { reason });
const columns = {
  agentId: agents.id,
  agentName: agents.name,
  agentMobile: agents.mobile,
  status: certificates.status,
  contentType: certificates.contentType,
  size: certificates.size,
  uploadedAt: certificates.uploadedAt,
  reviewReason: certificates.reviewReason,
  reviewedAt: certificates.reviewedAt,
};
type Row = {
  agentId: string;
  agentName: string;
  agentMobile: string;
  status: "pending_review" | "approved" | "rejected";
  contentType: "image/png" | "image/jpeg" | "application/pdf";
  size: number;
  uploadedAt: Date;
  reviewReason: string | null;
  reviewedAt: Date | null;
};
const view = (row: Row) => ({
  agent: {
    id: row.agentId,
    name: row.agentName,
    mobileMasked: `******${row.agentMobile.slice(-4)}`,
  },
  status: row.status,
  contentType: row.contentType,
  size: row.size,
  uploadedAt: row.uploadedAt.toISOString(),
  reviewReason: row.reviewReason,
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
});

export function createIibfRepository(db: Database["db"]) {
  const select = () =>
    db.select(columns).from(certificates).innerJoin(agents, eq(agents.id, certificates.agentId));
  return {
    async list({ status, page }: CertificateFilters) {
      // Oldest first so the review queue is worked in upload order.
      const rows = await select()
        .where(eq(certificates.status, status))
        .orderBy(asc(certificates.uploadedAt), asc(certificates.agentId))
        .limit(pageSize + 1)
        .offset((page - 1) * pageSize);
      return { items: rows.slice(0, pageSize).map(view), hasMore: rows.length > pageSize };
    },
    async getFile(agentId: string) {
      const [row] = await db
        .select({ ...columns, data: certificates.data })
        .from(certificates)
        .innerJoin(agents, eq(agents.id, certificates.agentId))
        .where(eq(certificates.agentId, agentId));
      if (!row) throw notFound("STAFF_IIBF_CERTIFICATE_DETAIL_AGENT_UNKNOWN");
      return { ...view(row), data: row.data.toString("base64") };
    },
    decide: (context: AuditContext, agentId: string, input: DecisionInput) =>
      db.transaction(async (tx) => {
        const approved = input.decision === "approve";
        const [updated] = await tx
          .update(certificates)
          .set({
            status: approved ? "approved" : "rejected",
            reviewReason: approved ? null : input.reason,
            reviewedAt: new Date(),
          })
          .where(and(eq(certificates.agentId, agentId), eq(certificates.status, "pending_review")))
          .returning({ agentId: certificates.agentId });
        if (!updated) {
          const [existing] = await tx
            .select({ agentId: certificates.agentId })
            .from(certificates)
            .where(eq(certificates.agentId, agentId));
          if (!existing) throw notFound("STAFF_IIBF_DECISION_CERTIFICATE_ROW_MISSING");
          throw new ApplicationError(
            409,
            "NOT_PENDING",
            "Certificate is not pending review",
            undefined,
            { reason: "STAFF_IIBF_DECISION_CERTIFICATE_NO_LONGER_PENDING" },
          );
        }
        await appendAudit(
          tx,
          context,
          approved ? "iibf.approve" : "iibf.reject",
          agentId,
          approved ? undefined : input.reason,
        );
        const [row] = await tx
          .select(columns)
          .from(certificates)
          .innerJoin(agents, eq(agents.id, certificates.agentId))
          .where(eq(certificates.agentId, agentId));
        return view(row!);
      }),
  };
}
