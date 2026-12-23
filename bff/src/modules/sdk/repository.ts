import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import type { GeofencePointCandidate, GeofenceSettingsConfig } from "./attendance.js";
import {
  attendanceEvents,
  attendanceGeofencePoints,
  attendanceGeofenceSettings,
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

interface SdkLocationPointInput {
  deviceId: string;
  seq: number;
  lat: number;
  lon: number;
  accuracyM: number;
  fixTime: Date;
  provider: string;
  isMock: boolean;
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

export function createSdkRepository(db?: Database["db"]): SdkRepository {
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
          })),
        )
        .onConflictDoNothing({
          target: [sdkLocationPoints.clientId, sdkLocationPoints.deviceId, sdkLocationPoints.seq],
        })
        .returning({ id: sdkLocationPoints.id });
      const accepted = inserted.length;
      return { accepted, duplicates: points.length - accepted };
    },

    async findAttendanceByIdempotencyKey(clientId, idempotencyKey) {
      const [row] = await database()
        .select()
        .from(attendanceEvents)
        .where(
          and(
            eq(attendanceEvents.clientId, clientId),
            eq(attendanceEvents.idempotencyKey, idempotencyKey),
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
