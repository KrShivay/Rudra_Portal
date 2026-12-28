import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import {
  buildEmployeeTrackingPeriods,
  DEFAULT_TRACKING_END_TIME,
  DEFAULT_TRACKING_INTERVAL_MINUTES,
  istDateString,
  TRAIL_CLOCK_SKEW_MS,
  TRAIL_MAX_AGE_MS,
  type GeofencePointCandidate,
  type GeofenceSettingsConfig,
} from "./attendance.js";
import {
  attendanceEvents,
  attendanceGeofencePoints,
  attendanceGeofenceSettings,
  attendanceTrackingSettings,
  SALES_CLIENT_ID,
  sdkFiles,
  sdkLocationPoints,
  sdkSubmissions,
} from "./schema.js";

interface SdkSubmissionRecord {
  id: string;
  journeyId: string;
  journeyVersion: number;
  clientId: string;
  subject: string;
  idempotencyKey: string;
  requestHash: string;
  reference: string;
  status: "accepted" | "rejected";
}

export interface SdkLocationPointInput {
  deviceId: string;
  seq: number;
  lat: number;
  lon: number;
  accuracyM: number;
  fixTime: Date;
  provider: string;
  isMock: boolean;
  address?: string | null;
}

export type TrailSkipReason = "FUTURE_TIME" | "TOO_OLD" | "AFTER_END_TIME" | "OUTSIDE_PUNCH";

export interface TrackingSettingsDto {
  trackingIntervalMinutes: number;
  trackingEndTime: string;
}

export interface SdkFileRecord {
  id: string;
  clientId: string;
  subject: string;
  mime: string;
  size: number;
  status: "uploaded" | "attached" | "expired";
}

interface AttendanceEventRecord {
  id: string;
  clientId: string;
  subject: string;
  eventType: "check_in" | "check_out";
  eventDate: string;
  idempotencyKey: string | null;
  requestHash: string | null;
  team: string | null;
  selfieFileId: string | null;
  livenessPassed: boolean;
  lat: number;
  lon: number;
  accuracy: number;
  isMock: boolean;
  geofenceStatus: "not_checked" | "inside" | "outside_flagged" | "outside_rejected";
  geofencePointId: string | null;
  geofenceDistanceM: number | null;
  status: "recorded" | "corrected" | "voided";
  createdAt: Date;
}

export interface SdkRepository {
  saveFile(params: {
    clientId: string;
    subject: string;
    sha256: string;
    mime: string;
    size: number;
    dataEnc: string;
  }): Promise<{ fileRef: string; sha256: string; mime: string; size: number }>;

  findFilesByIds(fileIds: string[]): Promise<SdkFileRecord[]>;

  findSubmissionByIdempotencyKey(
    clientId: string,
    idempotencyKey: string,
  ): Promise<SdkSubmissionRecord | null>;

  createSubmission(params: {
    journeyId: string;
    journeyVersion: number;
    clientId: string;
    subject: string;
    idempotencyKey: string;
    requestHash: string;
    payload: Record<string, unknown>;
    reference: string;
    fileIds: string[];
  }): Promise<{ id: string; reference: string }>;

  insertLocationPoints(
    clientId: string,
    subject: string,
    points: SdkLocationPointInput[],
  ): Promise<{ accepted: number; duplicates: number }>;

  findAttendanceByIdempotencyKey(
    clientId: string,
    idempotencyKey: string,
    employeeId?: string,
  ): Promise<AttendanceEventRecord | null>;

  findActiveDailyAttendance(
    clientId: string,
    subject: string,
    eventType: "check_in" | "check_out",
    eventDate: string,
  ): Promise<AttendanceEventRecord | null>;

  listTodayAttendance(
    clientId: string,
    subject: string,
    eventDate: string,
  ): Promise<AttendanceEventRecord[]>;

  getAttendanceGeofenceConfig(
    subject: string,
    team?: string,
  ): Promise<{ settings: GeofenceSettingsConfig; points: GeofencePointCandidate[] }>;

  getAttendanceTrackingSettings(date: string): Promise<TrackingSettingsDto>;

  createAttendanceEvent(params: {
    clientId: string;
    subject: string;
    eventType: "check_in" | "check_out";
    eventDate: string;
    idempotencyKey: string;
    requestHash: string;
    team: string | null;
    selfieFileId: string;
    livenessPassed: boolean;
    livenessDetails: Record<string, unknown> | null;
    lat: number;
    lon: number;
    accuracy: number;
    isMock: boolean;
    geofenceStatus: "not_checked" | "inside" | "outside_flagged" | "outside_rejected";
    geofencePointId: string | null;
    geofenceDistanceM: number | null;
    status: "recorded" | "voided";
    deviceInfo: Record<string, unknown> | null;
    attachSelfie: boolean;
  }): Promise<AttendanceEventRecord>;
}

/** The settings that applied on an IST date; a later change never rewrites earlier days. */
export async function readTrackingSettings(
  db: SdkDatabase,
  date: string,
): Promise<TrackingSettingsDto> {
  const [row] = await db
    .select({
      trackingIntervalMinutes: attendanceTrackingSettings.trackingIntervalMinutes,
      trackingEndTime: attendanceTrackingSettings.trackingEndTime,
    })
    .from(attendanceTrackingSettings)
    .where(lte(attendanceTrackingSettings.effectiveFrom, date))
    .orderBy(desc(attendanceTrackingSettings.effectiveFrom))
    .limit(1);
  return (
    row ?? {
      trackingIntervalMinutes: DEFAULT_TRACKING_INTERVAL_MINUTES,
      trackingEndTime: DEFAULT_TRACKING_END_TIME,
    }
  );
}

// Offline points belong to the punch periods of the IST day they were recorded.
export async function partitionEmployeeTrailPoints(
  db: Database["db"],
  employeeId: string,
  points: SdkLocationPointInput[],
  nowMs: number,
): Promise<{
  acceptedPoints: SdkLocationPointInput[];
  skippedPoints: Array<{ seq: number; reason: TrailSkipReason }>;
}> {
  // Only days within the accepted age are looked up, so a batch costs a bounded number of reads.
  const dates = [
    ...new Set(
      points
        .map((p) => p.fixTime.getTime())
        .filter((t) => t >= nowMs - TRAIL_MAX_AGE_MS && t <= nowMs + TRAIL_CLOCK_SKEW_MS)
        .map(istDateString),
    ),
  ];
  const punches =
    dates.length === 0
      ? []
      : await db
          .select({
            date: attendanceEvents.eventDate,
            createdAt: attendanceEvents.createdAt,
            eventType: attendanceEvents.eventType,
          })
          .from(attendanceEvents)
          .where(
            and(
              eq(attendanceEvents.clientId, SALES_CLIENT_ID),
              eq(attendanceEvents.subject, employeeId),
              inArray(attendanceEvents.eventDate, dates),
              inArray(attendanceEvents.status, ["recorded", "corrected"]),
            ),
          )
          .orderBy(asc(attendanceEvents.createdAt));

  const endTimes = new Map(
    await Promise.all(
      dates.map(
        async (date) => [date, (await readTrackingSettings(db, date)).trackingEndTime] as const,
      ),
    ),
  );
  const periodsByDate = new Map<string, ReturnType<typeof buildEmployeeTrackingPeriods>>();
  for (const date of dates) {
    const dayPunches = punches.filter((p) => p.date === date);
    periodsByDate.set(date, buildEmployeeTrackingPeriods(dayPunches, date, endTimes.get(date)!));
  }

  const acceptedPoints: SdkLocationPointInput[] = [];
  const skippedPoints: Array<{ seq: number; reason: TrailSkipReason }> = [];

  for (const point of points) {
    const fixMs = point.fixTime.getTime();
    if (fixMs > nowMs + TRAIL_CLOCK_SKEW_MS) {
      skippedPoints.push({ seq: point.seq, reason: "FUTURE_TIME" });
      continue;
    }
    if (fixMs < nowMs - TRAIL_MAX_AGE_MS) {
      skippedPoints.push({ seq: point.seq, reason: "TOO_OLD" });
      continue;
    }
    const date = istDateString(fixMs);
    const endTimeMs = Date.parse(`${date}T${endTimes.get(date)!}:00+05:30`);
    if (fixMs > endTimeMs + TRAIL_CLOCK_SKEW_MS) {
      skippedPoints.push({ seq: point.seq, reason: "AFTER_END_TIME" });
      continue;
    }
    const periods = periodsByDate.get(date) ?? [];
    const insidePunch = periods.some(
      (period) =>
        fixMs >= period.startedAtMs - TRAIL_CLOCK_SKEW_MS &&
        fixMs <= period.endedAtMs + TRAIL_CLOCK_SKEW_MS,
    );
    if (!insidePunch) {
      skippedPoints.push({ seq: point.seq, reason: "OUTSIDE_PUNCH" });
      continue;
    }
    acceptedPoints.push(point);
  }

  return { acceptedPoints, skippedPoints };
}

type SdkDatabase = Database["db"] | Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];

export async function withEmployeeAttendanceLock<T>(
  db: Database["db"],
  employeeId: string,
  work: (repository: SdkRepository) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    // Serialize all days so a retry across midnight still sees the original event.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${"sales:attendance:" + employeeId}, 0))`,
    );
    return work(createSdkRepository(tx));
  });
}

export function createSdkRepository(db?: SdkDatabase): SdkRepository {
  const database = () => {
    if (!db)
      throw new ApplicationError(503, "NOT_READY", "SDK database unavailable", {
        reason: "SDK_REPOSITORY_DATABASE_MISSING",
      });
    return db;
  };

  return {
    async saveFile({ clientId, subject, sha256, mime, size, dataEnc }) {
      const id = randomUUID();
      const storageRef = `db:${id}`;
      await database().insert(sdkFiles).values({
        id,
        clientId,
        subject,
        sha256,
        mime,
        size,
        storageRef,
        dataEnc,
        status: "uploaded",
      });
      return { fileRef: id, sha256, mime, size };
    },

    async findFilesByIds(fileIds) {
      if (fileIds.length === 0) return [];
      const uniqueIds = [...new Set(fileIds)];
      return database()
        .select({
          id: sdkFiles.id,
          clientId: sdkFiles.clientId,
          subject: sdkFiles.subject,
          mime: sdkFiles.mime,
          size: sdkFiles.size,
          status: sdkFiles.status,
        })
        .from(sdkFiles)
        .where(inArray(sdkFiles.id, uniqueIds));
    },

    async findSubmissionByIdempotencyKey(clientId, idempotencyKey) {
      const [row] = await database()
        .select({
          id: sdkSubmissions.id,
          journeyId: sdkSubmissions.journeyId,
          journeyVersion: sdkSubmissions.journeyVersion,
          clientId: sdkSubmissions.clientId,
          subject: sdkSubmissions.subject,
          idempotencyKey: sdkSubmissions.idempotencyKey,
          requestHash: sdkSubmissions.requestHash,
          reference: sdkSubmissions.reference,
          status: sdkSubmissions.status,
        })
        .from(sdkSubmissions)
        .where(
          and(
            eq(sdkSubmissions.clientId, clientId),
            eq(sdkSubmissions.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    },

    async createSubmission({
      journeyId,
      journeyVersion,
      clientId,
      subject,
      idempotencyKey,
      requestHash,
      payload,
      reference,
      fileIds,
    }) {
      return database().transaction(async (tx) => {
        if (fileIds.length > 0) {
          const uniqueFileIds = [...new Set(fileIds)];
          const rows = await tx
            .select({
              id: sdkFiles.id,
              clientId: sdkFiles.clientId,
              subject: sdkFiles.subject,
              status: sdkFiles.status,
            })
            .from(sdkFiles)
            .where(inArray(sdkFiles.id, uniqueFileIds))
            .for("update");

          const byId = new Map(rows.map((r) => [r.id, r]));
          for (const fileId of uniqueFileIds) {
            const file = byId.get(fileId);
            if (
              !file ||
              file.clientId !== clientId ||
              file.subject !== subject ||
              file.status !== "uploaded"
            ) {
              throw new ApplicationError(
                422,
                "SDK_FILE_INVALID",
                "Attached file reference is invalid or already used",
                { reason: "SDK_SUBMISSION_FILE_CLAIM_FAILED" },
              );
            }
          }

          await tx
            .update(sdkFiles)
            .set({ status: "attached", updatedAt: new Date() })
            .where(inArray(sdkFiles.id, uniqueFileIds));
        }

        const [inserted] = await tx
          .insert(sdkSubmissions)
          .values({
            journeyId,
            journeyVersion,
            clientId,
            subject,
            idempotencyKey,
            requestHash,
            payload,
            status: "accepted",
            reference,
          })
          .returning({ id: sdkSubmissions.id, reference: sdkSubmissions.reference });

        if (!inserted) {
          throw new ApplicationError(500, "INTERNAL_ERROR", "Failed to store submission", {
            reason: "SDK_SUBMISSION_INSERT_MISSING",
          });
        }
        return inserted;
      });
    },

    async insertLocationPoints(clientId, subject, points) {
      if (points.length === 0) return { accepted: 0, duplicates: 0 };
      const inserted = await database()
        .insert(sdkLocationPoints)
        .values(
          points.map((p) => ({
            clientId,
            subject,
            deviceId: p.deviceId,
            seq: p.seq,
            lat: p.lat,
            lon: p.lon,
            accuracy: p.accuracyM,
            fixTime: p.fixTime,
            provider: p.provider,
            isMock: p.isMock,
            address: p.address ?? null,
          })),
        )
        .onConflictDoNothing({
          target: [sdkLocationPoints.clientId, sdkLocationPoints.deviceId, sdkLocationPoints.seq],
        })
        .returning({ id: sdkLocationPoints.id });
      const accepted = inserted.length;
      return { accepted, duplicates: points.length - accepted };
    },

    async findAttendanceByIdempotencyKey(clientId, idempotencyKey, employeeId) {
      const [row] = await database()
        .select()
        .from(attendanceEvents)
        .where(
          and(
            eq(attendanceEvents.clientId, clientId),
            eq(attendanceEvents.idempotencyKey, idempotencyKey),
            employeeId ? eq(attendanceEvents.subject, employeeId) : undefined,
          ),
        )
        .limit(1);
      return row ?? null;
    },

    async findActiveDailyAttendance(clientId, subject, eventType, eventDate) {
      const [row] = await database()
        .select()
        .from(attendanceEvents)
        .where(
          and(
            eq(attendanceEvents.clientId, clientId),
            eq(attendanceEvents.subject, subject),
            eq(attendanceEvents.eventType, eventType),
            eq(attendanceEvents.eventDate, eventDate),
            inArray(attendanceEvents.status, ["recorded", "corrected"]),
          ),
        )
        .orderBy(desc(attendanceEvents.createdAt))
        .limit(1);
      return row ?? null;
    },

    async listTodayAttendance(clientId, subject, eventDate) {
      return database()
        .select()
        .from(attendanceEvents)
        .where(
          and(
            eq(attendanceEvents.clientId, clientId),
            eq(attendanceEvents.subject, subject),
            eq(attendanceEvents.eventDate, eventDate),
            inArray(attendanceEvents.status, ["recorded", "corrected"]),
          ),
        )
        .orderBy(desc(attendanceEvents.createdAt));
    },

    async getAttendanceTrackingSettings(date) {
      return readTrackingSettings(database(), date);
    },

    async getAttendanceGeofenceConfig(subject, team) {
      const dbConn = database();
      const [settingsRow] = await dbConn
        .select()
        .from(attendanceGeofenceSettings)
        .where(eq(attendanceGeofenceSettings.id, 1))
        .limit(1);
      const settings: GeofenceSettingsConfig = settingsRow
        ? {
            enabled: settingsRow.enabled,
            outsideAction: settingsRow.outsideAction,
            defaultRadiusM: settingsRow.defaultRadiusM,
          }
        : { enabled: false, outsideAction: "flag", defaultRadiusM: 200 };

      if (!settings.enabled) {
        return { settings, points: [] };
      }

      const scopeFilters = [
        eq(attendanceGeofencePoints.scopeType, "global"),
        and(
          eq(attendanceGeofencePoints.scopeType, "user"),
          eq(attendanceGeofencePoints.scopeValue, subject),
        ),
      ];
      if (team) {
        scopeFilters.push(
          and(
            eq(attendanceGeofencePoints.scopeType, "team"),
            eq(attendanceGeofencePoints.scopeValue, team),
          ),
        );
      }

      const points = await dbConn
        .select({
          id: attendanceGeofencePoints.id,
          name: attendanceGeofencePoints.name,
          pointType: attendanceGeofencePoints.pointType,
          scopeType: attendanceGeofencePoints.scopeType,
          scopeValue: attendanceGeofencePoints.scopeValue,
          lat: attendanceGeofencePoints.lat,
          lon: attendanceGeofencePoints.lon,
          radiusM: attendanceGeofencePoints.radiusM,
        })
        .from(attendanceGeofencePoints)
        .where(and(eq(attendanceGeofencePoints.status, "active"), or(...scopeFilters)));

      return { settings, points };
    },

    async createAttendanceEvent(params) {
      return database().transaction(async (tx) => {
        if (params.attachSelfie) {
          const [file] = await tx
            .select({
              id: sdkFiles.id,
              clientId: sdkFiles.clientId,
              subject: sdkFiles.subject,
              status: sdkFiles.status,
            })
            .from(sdkFiles)
            .where(eq(sdkFiles.id, params.selfieFileId))
            .limit(1);

          if (
            !file ||
            file.clientId !== params.clientId ||
            file.subject !== params.subject ||
            file.status !== "uploaded"
          ) {
            throw new ApplicationError(
              422,
              "SDK_FILE_INVALID",
              "Attached selfie file reference is invalid or already used",
              { reason: "SDK_ATTENDANCE_SELFIE_CLAIM_FAILED" },
            );
          }

          await tx
            .update(sdkFiles)
            .set({ status: "attached", updatedAt: new Date() })
            .where(eq(sdkFiles.id, params.selfieFileId));
        }

        const [inserted] = await tx
          .insert(attendanceEvents)
          .values({
            clientId: params.clientId,
            subject: params.subject,
            eventType: params.eventType,
            eventDate: params.eventDate,
            // Transaction start can predate a punch we waited for.
            createdAt: params.clientId === SALES_CLIENT_ID ? sql`clock_timestamp()` : undefined,
            idempotencyKey: params.idempotencyKey,
            requestHash: params.requestHash,
            team: params.team,
            selfieFileId: params.attachSelfie ? params.selfieFileId : null,
            livenessPassed: params.livenessPassed,
            livenessDetails: params.livenessDetails,
            lat: params.lat,
            lon: params.lon,
            accuracy: params.accuracy,
            isMock: params.isMock,
            geofenceStatus: params.geofenceStatus,
            geofencePointId: params.geofencePointId,
            geofenceDistanceM: params.geofenceDistanceM,
            status: params.status,
            deviceInfo: params.deviceInfo,
          })
          .returning();

        if (!inserted) {
          throw new ApplicationError(500, "INTERNAL_ERROR", "Failed to store attendance event", {
            reason: "SDK_ATTENDANCE_INSERT_MISSING",
          });
        }
        return inserted;
      });
    },
  };
}
