import type { AuditContext } from "../../platform/audit.js";
import type { createIncidentRepository, IncidentStatus } from "./repository.js";

type Repository = ReturnType<typeof createIncidentRepository>;

export type IncidentUpsertInput = {
  status: IncidentStatus;
  message?: string | null;
  startsAt?: string;
  endsAt?: string | null;
};

function serializeIncident(row: {
  serviceCode: string;
  status: IncidentStatus;
  message: string | null;
  startsAt: Date;
  endsAt: Date | null;
  updatedBy: string;
  updatedAt: Date;
}) {
  return {
    serviceCode: row.serviceCode,
    status: row.status,
    message: row.message,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createIncidentService(repository: Repository) {
  return {
    async list() {
      const rows = await repository.list();
      return rows.map(({ serviceCode, titleKey, incident }) => ({
        serviceCode,
        titleKey,
        incident: incident?.status
          ? {
              status: incident.status,
              message: incident.message,
              startsAt: incident.startsAt.toISOString(),
              endsAt: incident.endsAt?.toISOString() ?? null,
              updatedBy: incident.updatedBy,
              updatedAt: incident.updatedAt.toISOString(),
            }
          : null,
      }));
    },
    async upsert(context: AuditContext, serviceCode: string, input: IncidentUpsertInput) {
      const row = await repository.upsert(context, serviceCode, {
        status: input.status,
        message: input.message ?? null,
        startsAt: input.startsAt === undefined ? undefined : new Date(input.startsAt),
        endsAt: input.endsAt == null ? null : new Date(input.endsAt),
      });
      return serializeIncident(row);
    },
    remove: repository.remove,
  };
}
