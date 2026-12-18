import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { sdkFiles, sdkLocationPoints, sdkSubmissions } from "./schema.js";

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
  };
}
