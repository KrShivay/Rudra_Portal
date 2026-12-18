import { asc, eq } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { serviceCatalogue, serviceIncidents } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";

export type IncidentStatus = typeof serviceIncidents.$inferInsert.status;
type ServiceCode = typeof serviceCatalogue.$inferSelect.code;

export type IncidentUpsertValues = {
  status: IncidentStatus;
  message: string | null;
  startsAt?: Date;
  endsAt: Date | null;
};

function checkRange(startsAt: Date, endsAt: Date | null) {
  if (endsAt && endsAt <= startsAt)
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "End time must be after start time",
      ["endsAt"],
      { reason: "STAFF_INCIDENT_END_NOT_AFTER_START" },
    );
}

export function createIncidentRepository(db: Database["db"]) {
  const notFound = (reason: string) =>
    new ApplicationError(404, "NOT_FOUND", "Service not found", undefined, { reason });

  return {
    list: () =>
      db
        .select({
          serviceCode: serviceCatalogue.code,
          titleKey: serviceCatalogue.titleKey,
          incident: {
            status: serviceIncidents.status,
            message: serviceIncidents.message,
            startsAt: serviceIncidents.startsAt,
            endsAt: serviceIncidents.endsAt,
            updatedBy: serviceIncidents.updatedBy,
            updatedAt: serviceIncidents.updatedAt,
          },
        })
        .from(serviceCatalogue)
        .leftJoin(serviceIncidents, eq(serviceCatalogue.code, serviceIncidents.serviceCode))
        .orderBy(asc(serviceCatalogue.sortOrder), asc(serviceCatalogue.code)),

    async upsert(context: AuditContext, serviceCode: string, values: IncidentUpsertValues) {
      return db.transaction(async (tx) => {
        const [service] = await tx
          .select({ code: serviceCatalogue.code })
          .from(serviceCatalogue)
          .where(eq(serviceCatalogue.code, serviceCode as ServiceCode));
        if (!service) throw notFound("STAFF_INCIDENT_UPSERT_SERVICE_CODE_UNKNOWN");
        const [existing] = await tx
          .select({ startsAt: serviceIncidents.startsAt })
          .from(serviceIncidents)
          .where(eq(serviceIncidents.serviceCode, service.code))
          .for("update");
        const now = new Date();
        const effectiveStart = values.startsAt ?? existing?.startsAt ?? now;
        checkRange(effectiveStart, values.endsAt);
        const [row] = await tx
          .insert(serviceIncidents)
          .values({
            serviceCode: service.code,
            status: values.status,
            message: values.message,
            startsAt: effectiveStart,
            endsAt: values.endsAt,
            updatedBy: context.actor!.id,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: serviceIncidents.serviceCode,
            set: {
              status: values.status,
              message: values.message,
              ...(values.startsAt ? { startsAt: values.startsAt } : {}),
              endsAt: values.endsAt,
              updatedBy: context.actor!.id,
              updatedAt: now,
            },
          })
          .returning();
        await appendAudit(tx, context, "incident.upsert", service.code);
        return row!;
      });
    },

    async remove(context: AuditContext, serviceCode: string) {
      await db.transaction(async (tx) => {
        const [service] = await tx
          .select({ code: serviceCatalogue.code })
          .from(serviceCatalogue)
          .where(eq(serviceCatalogue.code, serviceCode as ServiceCode));
        if (!service) throw notFound("STAFF_INCIDENT_DELETE_SERVICE_CODE_UNKNOWN");
        await tx.delete(serviceIncidents).where(eq(serviceIncidents.serviceCode, service.code));
        await appendAudit(tx, context, "incident.delete", service.code);
      });
    },
  };
}
