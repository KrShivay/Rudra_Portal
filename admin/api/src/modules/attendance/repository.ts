import { and, count, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  attendanceEvents,
  attendanceGeofencePoints,
  attendanceGeofenceSettings,
  attendanceTrackingSettings,
  salesEmployees,
  sdkClients,
} from "../../platform/db-schema.js";

export interface AttendanceListFilters {
  from?: string;
  to?: string;
  subject?: string;
  status?: "recorded" | "corrected" | "voided";
  flagged?: boolean;
  eventType?: "check_in" | "check_out";
  limit: number;
  offset: number;
}

export interface AttendanceEventSummary {
  id: string;
  clientId: string;
  employeeName: string | null;
  employeeCode: string | null;
  clientName: string | null;
  tenant: string | null;
  subject: string;
  team: string | null;
  eventType: "check_in" | "check_out";
  eventDate: string;
  livenessPassed: boolean;
  lat: number;
  lon: number;
  accuracy: number;
  isMock: boolean;
  geofenceStatus: "not_checked" | "inside" | "outside_flagged" | "outside_rejected";
  geofencePointId: string | null;
  geofencePointName: string | null;
  geofenceDistanceM: number | null;
  status: "recorded" | "corrected" | "voided";
  correctedBy: string | null;
  correctionReason: string | null;
  correctedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceEventDetail extends AttendanceEventSummary {
  selfieFileId: string | null;
  livenessDetails: Record<string, unknown> | null;
  deviceInfo: Record<string, unknown> | null;
}

export interface GeofenceSettingsDto {
  enabled: boolean;
  outsideAction: "flag" | "reject";
  defaultRadiusM: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface TrackingSettingsDto {
  trackingIntervalMinutes: number;
  trackingEndTime: string;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface GeofencePointDto {
  id: string;
  name: string;
  pointType: "office" | "beat";
  scopeType: "global" | "team" | "user";
  scopeValue: string | null;
  lat: number;
  lon: number;
  radiusM: number;
  status: "active" | "inactive";
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_GEOFENCE_SETTINGS: GeofenceSettingsDto = {
  enabled: false,
  outsideAction: "flag",
  defaultRadiusM: 200,
  updatedBy: null,
  updatedAt: null,
};

const DEFAULT_TRACKING_SETTINGS: TrackingSettingsDto = {
  trackingIntervalMinutes: 5,
  trackingEndTime: "20:00",
  updatedBy: null,
  updatedAt: null,
};

function mapEventSummary(row: {
  event: typeof attendanceEvents.$inferSelect;
  employeeName: string | null;
  employeeCode: string | null;
  clientName: string | null;
  tenant: string | null;
  pointName: string | null;
}): AttendanceEventSummary {
  const { event, clientName, tenant, pointName } = row;
  return {
    id: event.id,
    clientId: event.clientId,
    clientName,
    tenant,
    subject: event.subject,
    employeeName: row.employeeName,
    employeeCode: row.employeeCode,
    team: event.team,
    eventType: event.eventType,
    eventDate: event.eventDate,
    livenessPassed: event.livenessPassed,
    lat: event.lat,
    lon: event.lon,
    accuracy: event.accuracy,
    isMock: event.isMock,
    geofenceStatus: event.geofenceStatus,
    geofencePointId: event.geofencePointId,
    geofencePointName: pointName,
    geofenceDistanceM: event.geofenceDistanceM,
    status: event.status,
    correctedBy: event.correctedBy,
    correctionReason: event.correctionReason,
    correctedAt: event.correctedAt ? event.correctedAt.toISOString() : null,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

function mapEventRow(row: {
  event: typeof attendanceEvents.$inferSelect;
  employeeName: string | null;
  employeeCode: string | null;
  clientName: string | null;
  tenant: string | null;
  pointName: string | null;
}): AttendanceEventDetail {
  const { event } = row;
  return {
    ...mapEventSummary(row),
    selfieFileId: event.selfieFileId,
    livenessDetails: event.livenessDetails,
    deviceInfo: event.deviceInfo,
  };
}

function mapPointRow(row: typeof attendanceGeofencePoints.$inferSelect): GeofencePointDto {
  return {
    id: row.id,
    name: row.name,
    pointType: row.pointType,
    scopeType: row.scopeType,
    scopeValue: row.scopeValue,
    lat: row.lat,
    lon: row.lon,
    radiusM: row.radiusM,
    status: row.status,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// Match only the reserved field client in BFF migration 0067. Partner subjects are opaque.
const employeeJoin = and(
  eq(attendanceEvents.clientId, "cf7006b3-bc17-4ac5-a872-bcc9cdb5e5eb"),
  eq(attendanceEvents.subject, sql`${salesEmployees.id}::text`),
);

export function createAttendanceRepository(db: Database["db"]) {
  return {
    async listEvents(
      filters: AttendanceListFilters,
    ): Promise<{ items: AttendanceEventSummary[]; total: number }> {
      const conditions = [];
      if (filters.from) conditions.push(gte(attendanceEvents.eventDate, filters.from));
      if (filters.to) conditions.push(lte(attendanceEvents.eventDate, filters.to));
      if (filters.subject) {
        const pattern = `%${filters.subject.trim()}%`;
        conditions.push(
          or(
            ilike(salesEmployees.fullName, pattern),
            ilike(salesEmployees.employeeCode, pattern),
            ilike(attendanceEvents.subject, pattern),
            ilike(attendanceEvents.team, pattern),
          ),
        );
      }
      if (filters.status) conditions.push(eq(attendanceEvents.status, filters.status));
      if (filters.eventType) conditions.push(eq(attendanceEvents.eventType, filters.eventType));
      if (filters.flagged === true) {
        conditions.push(
          inArray(attendanceEvents.geofenceStatus, ["outside_flagged", "outside_rejected"]),
        );
      } else if (filters.flagged === false) {
        conditions.push(inArray(attendanceEvents.geofenceStatus, ["not_checked", "inside"]));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [countRow] = await db
        .select({ total: count() })
        .from(attendanceEvents)
        .leftJoin(salesEmployees, employeeJoin)
        .where(whereClause);

      const rows = await db
        .select({
          event: attendanceEvents,
          employeeName: salesEmployees.fullName,
          employeeCode: salesEmployees.employeeCode,
          clientName: sdkClients.name,
          tenant: sdkClients.tenant,
          pointName: attendanceGeofencePoints.name,
        })
        .from(attendanceEvents)
        .leftJoin(salesEmployees, employeeJoin)
        .leftJoin(sdkClients, eq(attendanceEvents.clientId, sdkClients.id))
        .leftJoin(
          attendanceGeofencePoints,
          eq(attendanceEvents.geofencePointId, attendanceGeofencePoints.id),
        )
        .where(whereClause)
        .orderBy(desc(attendanceEvents.eventDate), desc(attendanceEvents.createdAt))
        .limit(filters.limit)
        .offset(filters.offset);

      return {
        items: rows.map(mapEventSummary),
        total: Number(countRow?.total ?? 0),
      };
    },

    async getEvent(id: string): Promise<AttendanceEventDetail | null> {
      const [row] = await db
        .select({
          event: attendanceEvents,
          employeeName: salesEmployees.fullName,
          employeeCode: salesEmployees.employeeCode,
          clientName: sdkClients.name,
          tenant: sdkClients.tenant,
          pointName: attendanceGeofencePoints.name,
        })
        .from(attendanceEvents)
        .leftJoin(salesEmployees, employeeJoin)
        .leftJoin(sdkClients, eq(attendanceEvents.clientId, sdkClients.id))
        .leftJoin(
          attendanceGeofencePoints,
          eq(attendanceEvents.geofencePointId, attendanceGeofencePoints.id),
        )
        .where(eq(attendanceEvents.id, id))
        .limit(1);
      return row ? mapEventRow(row) : null;
    },

    async correctEvent(params: {
      id: string;
      status: "recorded" | "corrected" | "voided";
      reason: string;
      actorEmail: string;
      audit: AuditContext;
    }): Promise<AttendanceEventDetail | null> {
      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(attendanceEvents)
          .where(eq(attendanceEvents.id, params.id))
          .limit(1);
        if (!existing) return null;

        const now = new Date();
        const before = {
          status: existing.status,
          correctedBy: existing.correctedBy,
          correctionReason: existing.correctionReason,
        };
        const after = {
          status: params.status,
          correctedBy: params.actorEmail,
          correctionReason: params.reason,
        };

        await tx
          .update(attendanceEvents)
          .set({
            status: params.status,
            correctedBy: params.actorEmail,
            correctionReason: params.reason,
            correctedAt: now,
            updatedAt: now,
          })
          .where(eq(attendanceEvents.id, params.id));

        await appendAudit(
          tx,
          params.audit,
          "attendance.correct",
          `attendance_event:${params.id}`,
          params.reason,
          undefined,
          { before, after },
        );

        const [updated] = await tx
          .select({
            event: attendanceEvents,
            employeeName: salesEmployees.fullName,
            employeeCode: salesEmployees.employeeCode,
            clientName: sdkClients.name,
            tenant: sdkClients.tenant,
            pointName: attendanceGeofencePoints.name,
          })
          .from(attendanceEvents)
          .leftJoin(salesEmployees, employeeJoin)
          .leftJoin(sdkClients, eq(attendanceEvents.clientId, sdkClients.id))
          .leftJoin(
            attendanceGeofencePoints,
            eq(attendanceEvents.geofencePointId, attendanceGeofencePoints.id),
          )
          .where(eq(attendanceEvents.id, params.id))
          .limit(1);

        if (!updated) return null;
        return mapEventRow(updated);
      });
    },

    async getGeofenceSettings(): Promise<GeofenceSettingsDto> {
      const [row] = await db
        .select()
        .from(attendanceGeofenceSettings)
        .where(eq(attendanceGeofenceSettings.id, 1))
        .limit(1);
      if (!row) return DEFAULT_GEOFENCE_SETTINGS;
      return {
        enabled: row.enabled,
        outsideAction: row.outsideAction,
        defaultRadiusM: row.defaultRadiusM,
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt.toISOString(),
      };
    },

    async updateGeofenceSettings(params: {
      enabled: boolean;
      outsideAction: "flag" | "reject";
      defaultRadiusM: number;
      reason: string;
      actorEmail: string;
      audit: AuditContext;
    }): Promise<GeofenceSettingsDto> {
      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(attendanceGeofenceSettings)
          .where(eq(attendanceGeofenceSettings.id, 1))
          .limit(1);
        const before = existing
          ? {
              enabled: existing.enabled,
              outsideAction: existing.outsideAction,
              defaultRadiusM: existing.defaultRadiusM,
            }
          : {
              enabled: DEFAULT_GEOFENCE_SETTINGS.enabled,
              outsideAction: DEFAULT_GEOFENCE_SETTINGS.outsideAction,
              defaultRadiusM: DEFAULT_GEOFENCE_SETTINGS.defaultRadiusM,
            };
        const after = {
          enabled: params.enabled,
          outsideAction: params.outsideAction,
          defaultRadiusM: params.defaultRadiusM,
        };
        const now = new Date();
        const [saved] = await tx
          .insert(attendanceGeofenceSettings)
          .values({
            id: 1,
            enabled: params.enabled,
            outsideAction: params.outsideAction,
            defaultRadiusM: params.defaultRadiusM,
            updatedBy: params.actorEmail,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: attendanceGeofenceSettings.id,
            set: {
              enabled: params.enabled,
              outsideAction: params.outsideAction,
              defaultRadiusM: params.defaultRadiusM,
              updatedBy: params.actorEmail,
              updatedAt: now,
            },
          })
          .returning();

        await appendAudit(
          tx,
          params.audit,
          "attendance.geofence.settings.update",
          "attendance_geofence_settings",
          params.reason,
          undefined,
          { before, after },
        );

        return {
          enabled: saved!.enabled,
          outsideAction: saved!.outsideAction,
          defaultRadiusM: saved!.defaultRadiusM,
          updatedBy: saved!.updatedBy,
          updatedAt: saved!.updatedAt.toISOString(),
        };
      });
    },

    async getTrackingSettings(): Promise<TrackingSettingsDto> {
      const [row] = await db
        .select()
        .from(attendanceTrackingSettings)
        .orderBy(desc(attendanceTrackingSettings.effectiveFrom))
        .limit(1);
      if (!row) return DEFAULT_TRACKING_SETTINGS;
      return {
        trackingIntervalMinutes: row.trackingIntervalMinutes,
        trackingEndTime: row.trackingEndTime,
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt.toISOString(),
      };
    },

    async updateTrackingSettings(params: {
      trackingIntervalMinutes: number;
      trackingEndTime: string;
      reason: string;
      actorEmail: string;
      audit: AuditContext;
    }): Promise<TrackingSettingsDto> {
      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(attendanceTrackingSettings)
          .orderBy(desc(attendanceTrackingSettings.effectiveFrom))
          .limit(1);
        const before = existing
          ? {
              trackingIntervalMinutes: existing.trackingIntervalMinutes,
              trackingEndTime: existing.trackingEndTime,
            }
          : {
              trackingIntervalMinutes: DEFAULT_TRACKING_SETTINGS.trackingIntervalMinutes,
              trackingEndTime: DEFAULT_TRACKING_SETTINGS.trackingEndTime,
            };
        const after = {
          trackingIntervalMinutes: params.trackingIntervalMinutes,
          trackingEndTime: params.trackingEndTime,
        };
        const now = new Date();
        // The change starts today (IST); earlier days keep the values they had.
        const effectiveFrom = new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
        const [saved] = await tx
          .insert(attendanceTrackingSettings)
          .values({
            effectiveFrom,
            trackingIntervalMinutes: params.trackingIntervalMinutes,
            trackingEndTime: params.trackingEndTime,
            updatedBy: params.actorEmail,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: attendanceTrackingSettings.effectiveFrom,
            set: {
              trackingIntervalMinutes: params.trackingIntervalMinutes,
              trackingEndTime: params.trackingEndTime,
              updatedBy: params.actorEmail,
              updatedAt: now,
            },
          })
          .returning();

        await appendAudit(
          tx,
          params.audit,
          "attendance.tracking.settings.update",
          "attendance_tracking_settings",
          params.reason,
          undefined,
          { before, after },
        );

        return {
          trackingIntervalMinutes: saved!.trackingIntervalMinutes,
          trackingEndTime: saved!.trackingEndTime,
          updatedBy: saved!.updatedBy,
          updatedAt: saved!.updatedAt.toISOString(),
        };
      });
    },

    async listGeofencePoints(): Promise<GeofencePointDto[]> {
      const rows = await db
        .select()
        .from(attendanceGeofencePoints)
        .orderBy(desc(attendanceGeofencePoints.createdAt));
      return rows.map(mapPointRow);
    },

    async createGeofencePoint(params: {
      name: string;
      pointType: "office" | "beat";
      scopeType: "global" | "team" | "user";
      scopeValue: string | null;
      lat: number;
      lon: number;
      radiusM: number;
      actorEmail: string;
      audit: AuditContext;
    }): Promise<GeofencePointDto> {
      return db.transaction(async (tx) => {
        const [created] = await tx
          .insert(attendanceGeofencePoints)
          .values({
            name: params.name,
            pointType: params.pointType,
            scopeType: params.scopeType,
            scopeValue: params.scopeValue,
            lat: params.lat,
            lon: params.lon,
            radiusM: params.radiusM,
            status: "active",
            createdBy: params.actorEmail,
          })
          .returning();

        await appendAudit(
          tx,
          params.audit,
          "attendance.geofence.point.create",
          `attendance_geofence_point:${created!.id}`,
          undefined,
          undefined,
          { after: mapPointRow(created!) },
        );

        return mapPointRow(created!);
      });
    },

    async updateGeofencePoint(params: {
      id: string;
      patch: {
        name?: string;
        pointType?: "office" | "beat";
        scopeType?: "global" | "team" | "user";
        scopeValue?: string | null;
        lat?: number;
        lon?: number;
        radiusM?: number;
        status?: "active" | "inactive";
      };
      reason?: string;
      audit: AuditContext;
    }): Promise<GeofencePointDto | "scope_value_required" | null> {
      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(attendanceGeofencePoints)
          .where(eq(attendanceGeofencePoints.id, params.id))
          .limit(1);
        if (!existing) return null;

        const nextScopeType = params.patch.scopeType ?? existing.scopeType;
        const nextScopeValue =
          nextScopeType === "global"
            ? null
            : params.patch.scopeValue !== undefined
              ? params.patch.scopeValue
              : existing.scopeValue;

        if (nextScopeType !== "global" && !nextScopeValue) {
          return "scope_value_required";
        }

        const [updated] = await tx
          .update(attendanceGeofencePoints)
          .set({
            ...(params.patch.name !== undefined ? { name: params.patch.name } : {}),
            ...(params.patch.pointType !== undefined ? { pointType: params.patch.pointType } : {}),
            ...(params.patch.scopeType !== undefined ? { scopeType: params.patch.scopeType } : {}),
            scopeValue: nextScopeValue,
            ...(params.patch.lat !== undefined ? { lat: params.patch.lat } : {}),
            ...(params.patch.lon !== undefined ? { lon: params.patch.lon } : {}),
            ...(params.patch.radiusM !== undefined ? { radiusM: params.patch.radiusM } : {}),
            ...(params.patch.status !== undefined ? { status: params.patch.status } : {}),
            updatedAt: new Date(),
          })
          .where(eq(attendanceGeofencePoints.id, params.id))
          .returning();

        await appendAudit(
          tx,
          params.audit,
          "attendance.geofence.point.update",
          `attendance_geofence_point:${params.id}`,
          params.reason,
          undefined,
          { before: mapPointRow(existing), after: mapPointRow(updated!) },
        );

        return mapPointRow(updated!);
      });
    },
  };
}

export type AttendanceRepository = ReturnType<typeof createAttendanceRepository>;
