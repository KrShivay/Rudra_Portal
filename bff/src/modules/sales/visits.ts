import { createHash } from "node:crypto";
import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { salesEmployees, salesLeads, salesVisits } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { createKeyring } from "../../platform/keyring.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import type { RequestGeo } from "../../platform/request-geo.js";
import { unseal } from "../../platform/sealed.js";
import type { AuditWriter } from "../auth/service.js";
import { SALES_CLIENT_ID, sdkFiles, sdkOptionItems, sdkOptionLists } from "../sdk/schema.js";
import { isPgUniqueViolation, OPEN_LEAD_STATUSES, type LeadStatus } from "./leads-status.js";
import { ownLineEmployeePredicate, visibleEmployeePredicate } from "./visibility.js";

const VISIT_OUTCOME_LIST_KEY = "visitOutcomeData";
export type VisitSubjectType = "lead" | "joiner";

type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify([createdAt.toISOString(), id]), "utf8").toString("base64url");
}

function decodeCursor(raw: string): { createdAt: Date; id: string } {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== 2) throw new Error("bad_shape");
    const [ts, id] = parsed;
    if (typeof ts !== "string" || typeof id !== "string") throw new Error("bad_types");
    const date = new Date(ts);
    if (Number.isNaN(date.getTime()) || !/^[0-9a-f-]{36}$/i.test(id)) {
      throw new Error("bad_values");
    }
    return { createdAt: date, id };
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid paging cursor", {
      reason: "SALES_VISIT_CURSOR_INVALID",
      fieldErrors: { cursor: "FIELD_VISIT_CURSOR" },
    });
  }
}

export function canRecordVisitForSubject(params: {
  subjectType: "lead" | "joiner" | "overdue_loan";
  permissions: readonly string[];
  inOwnLine: boolean;
  leadStatus?: string;
  agentId?: string | null;
  listed?: boolean;
}): boolean {
  if (!params.inOwnLine) return false;
  if (params.subjectType === "overdue_loan") {
    return params.permissions.includes("sales.overdue.capture") && params.listed === true;
  }
  if (!params.permissions.includes("sales.visits.create")) return false;
  if (params.subjectType === "joiner") {
    return params.leadStatus === "approved" && Boolean(params.agentId);
  }
  return OPEN_LEAD_STATUSES.includes(params.leadStatus as LeadStatus);
}

export async function claimSdkImageFile(
  tx: Tx,
  fileId: string,
  employeeId: string,
  now: Date,
  invalidPhoto: () => ApplicationError,
) {
  const [file] = await tx
    .select({
      id: sdkFiles.id,
      clientId: sdkFiles.clientId,
      subject: sdkFiles.subject,
      mime: sdkFiles.mime,
      status: sdkFiles.status,
    })
    .from(sdkFiles)
    .where(and(eq(sdkFiles.id, fileId), eq(sdkFiles.subject, employeeId)))
    .for("update");

  if (
    !file ||
    file.clientId !== SALES_CLIENT_ID ||
    file.subject !== employeeId ||
    file.status !== "uploaded" ||
    !file.mime.startsWith("image/")
  ) {
    throw invalidPhoto();
  }

  await tx
    .update(sdkFiles)
    .set({ status: "attached", updatedAt: now })
    .where(eq(sdkFiles.id, fileId));
}

export interface CreateVisitInput {
  subjectType: VisitSubjectType;
  subjectId: string;
  shopPhotoFileId: string;
  outcome: string;
  remarks?: string | null;
  nextVisitAt?: string | null;
}

export interface VisitActor {
  employeeId: string;
  permissions: string[];
}

export interface AuditContext {
  requestId: string;
  ip: string;
}

export function createSalesVisitsService(deps: {
  db: Database["db"] | undefined;
  keyring: Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;
  audit: AuditWriter;
  clock?: () => Date;
}) {
  const { db: maybeDb, keyring, audit, clock = () => new Date() } = deps;
  const requireDb = () => {
    if (!maybeDb) {
      throw new ApplicationError(503, "NOT_READY", "Sales database unavailable", {
        reason: "SALES_VISITS_DATABASE_MISSING",
      });
    }
    return maybeDb;
  };

  async function loadOutcomeMap(
    conn: Tx | Database["db"],
    activeOnly: boolean,
  ): Promise<Map<string, { labelEn: string; labelHi: string }>> {
    const conditions = [eq(sdkOptionItems.listKey, VISIT_OUTCOME_LIST_KEY)];
    if (activeOnly) {
      conditions.push(eq(sdkOptionItems.status, "active"));
      conditions.push(eq(sdkOptionLists.status, "active"));
    }
    const rows = await conn
      .select({
        value: sdkOptionItems.value,
        labelEn: sdkOptionItems.labelEn,
        labelHi: sdkOptionItems.labelHi,
      })
      .from(sdkOptionItems)
      .innerJoin(sdkOptionLists, eq(sdkOptionLists.key, sdkOptionItems.listKey))
      .where(and(...conditions));
    return new Map(rows.map((r) => [r.value, { labelEn: r.labelEn, labelHi: r.labelHi }]));
  }

  async function claimShopPhoto(tx: Tx, fileId: string, employeeId: string, now: Date) {
    await claimSdkImageFile(
      tx,
      fileId,
      employeeId,
      now,
      () =>
        new ApplicationError(422, "VALIDATION_ERROR", "Invalid photo", {
          reason: "SALES_VISIT_PHOTO_INVALID",
          fieldErrors: { shopPhotoFileId: "FIELD_VISIT_SHOP_PHOTO" },
        }),
    );
  }

  async function getVisitOptions(language: MessageLanguage) {
    const db = requireDb();
    const [list] = await db
      .select({ key: sdkOptionLists.key })
      .from(sdkOptionLists)
      .where(
        and(eq(sdkOptionLists.key, VISIT_OUTCOME_LIST_KEY), eq(sdkOptionLists.status, "active")),
      )
      .limit(1);

    if (!list) return { outcomes: [] };

    const items = await db
      .select({
        value: sdkOptionItems.value,
        labelEn: sdkOptionItems.labelEn,
        labelHi: sdkOptionItems.labelHi,
        sort: sdkOptionItems.sort,
      })
      .from(sdkOptionItems)
      .where(
        and(
          eq(sdkOptionItems.listKey, VISIT_OUTCOME_LIST_KEY),
          eq(sdkOptionItems.status, "active"),
        ),
      )
      .orderBy(asc(sdkOptionItems.sort), asc(sdkOptionItems.labelEn));

    return {
      outcomes: items.map((i) => ({
        value: i.value,
        label: language === "hi" && i.labelHi ? i.labelHi : i.labelEn,
        sort: i.sort,
      })),
    };
  }

  function formatVisit(
    row: typeof salesVisits.$inferSelect,
    emp: { fullName: string; employeeCode: string },
    outcomeLabel: string,
  ) {
    return {
      id: row.id,
      subjectType: row.subjectType as VisitSubjectType,
      subjectId: row.subjectId,
      interactionType: row.interactionType as "visit" | "call",
      employeeId: row.employeeId,
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
      shopPhotoFileId: row.shopPhotoFileId!,
      latitude: row.latitude!,
      longitude: row.longitude!,
      accuracyM: row.accuracyM!,
      locationFixAt: row.locationFixAt!.toISOString(),
      distanceM: row.distanceM,
      outcome: row.outcome,
      outcomeLabel,
      remarks: row.remarks,
      nextVisitAt: row.nextVisitAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async function createVisit(
    actor: VisitActor,
    input: CreateVisitInput,
    clientKey: string,
    geo: RequestGeo,
    language: MessageLanguage,
    ctx: AuditContext,
  ) {
    const normalized = {
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      shopPhotoFileId: input.shopPhotoFileId,
      outcome: input.outcome.trim(),
      remarks: input.remarks?.trim() || null,
      nextVisitAt: input.nextVisitAt ? new Date(input.nextVisitAt).toISOString() : null,
    };
    const reqHash = sha256Hex(canonicalJson(normalized));
    const now = clock();

    const result = await requireDb().transaction(async (tx) => {
      const [employee] = await tx
        .select({
          id: salesEmployees.id,
          status: salesEmployees.status,
          fullName: salesEmployees.fullName,
          employeeCode: salesEmployees.employeeCode,
        })
        .from(salesEmployees)
        .where(eq(salesEmployees.id, actor.employeeId))
        // No key update: events of other requests may still reference this employee, so they never deadlock.
        .for("no key update");

      if (!employee || employee.status !== "active") {
        throw new ApplicationError(403, "SALES_VISIT_FORBIDDEN", "Employee is inactive", {
          reason: "SALES_VISIT_CREATOR_INACTIVE",
        });
      }

      const [existingByKey] = await tx
        .select()
        .from(salesVisits)
        .where(
          and(eq(salesVisits.employeeId, actor.employeeId), eq(salesVisits.clientKey, clientKey)),
        )
        .limit(1);

      if (existingByKey) {
        if (existingByKey.requestHash !== reqHash) {
          throw new ApplicationError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Client key reused with different request body",
            { reason: "SALES_VISIT_IDEMPOTENCY_MISMATCH" },
          );
        }
        const outcomes = await loadOutcomeMap(tx, false);
        const match = outcomes.get(existingByKey.outcome);
        const outcomeLabel = match
          ? language === "hi" && match.labelHi
            ? match.labelHi
            : match.labelEn
          : existingByKey.outcome;
        return { visit: existingByKey, employee, outcomeLabel, replayed: true };
      }

      const fieldErrors: Record<string, FieldMessage> = {};
      if (normalized.remarks && normalized.remarks.length > 500) {
        fieldErrors.remarks = "FIELD_VISIT_REMARKS";
      }
      if (input.nextVisitAt !== undefined && input.nextVisitAt !== null) {
        if (Number.isNaN(Date.parse(input.nextVisitAt))) {
          fieldErrors.nextVisitAt = "FIELD_VISIT_NEXT_VISIT_AT";
        }
      }
      const outcomes = await loadOutcomeMap(tx, true);
      if (!normalized.outcome || !outcomes.has(normalized.outcome)) {
        fieldErrors.outcome = "FIELD_VISIT_OUTCOME";
      }
      if (Object.keys(fieldErrors).length > 0) {
        throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid visit details", {
          reason: "SALES_VISIT_VALIDATION_FAILED",
          fieldErrors,
        });
      }

      const subjectPredicate =
        normalized.subjectType === "lead"
          ? eq(salesLeads.id, normalized.subjectId)
          : and(eq(salesLeads.agentId, normalized.subjectId), eq(salesLeads.status, "approved"));

      const [subjectRow] = await tx
        .select({
          lead: salesLeads,
          inOwnLine: ownLineEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
        })
        .from(salesLeads)
        .where(
          and(
            subjectPredicate,
            visibleEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
          ),
        )
        .for("update")
        .limit(1);

      if (!subjectRow) {
        throw new ApplicationError(404, "SALES_VISIT_NOT_FOUND", "Subject not found", {
          reason: "SALES_VISIT_SUBJECT_HIDDEN_OR_UNKNOWN",
        });
      }
      if (!subjectRow.inOwnLine) {
        throw new ApplicationError(
          403,
          "SALES_VISIT_TAIL_READ_ONLY",
          "Tail-mapped subjects are read-only.",
          { reason: "SALES_VISIT_SUBJECT_TAIL_READ_ONLY" },
        );
      }

      const lead = subjectRow.lead;
      if (
        !canRecordVisitForSubject({
          subjectType: normalized.subjectType,
          permissions: actor.permissions,
          inOwnLine: subjectRow.inOwnLine,
          leadStatus: lead.status,
          agentId: lead.agentId,
        })
      ) {
        throw new ApplicationError(
          409,
          "SALES_VISIT_SUBJECT_CLOSED",
          "Visits can only be recorded on open leads or joiners.",
          { reason: "SALES_VISIT_SUBJECT_CLOSED" },
        );
      }

      await claimShopPhoto(tx, normalized.shopPhotoFileId, actor.employeeId, now);

      const hasLeadCoords =
        lead.latitude !== null &&
        lead.longitude !== null &&
        Number.isFinite(lead.latitude) &&
        Number.isFinite(lead.longitude);
      const distanceM = hasLeadCoords
        ? Math.round(haversineMeters(lead.latitude, lead.longitude, geo.latitude, geo.longitude))
        : null;

      let inserted: typeof salesVisits.$inferSelect | undefined;
      try {
        [inserted] = await tx.transaction(async (sp) =>
          sp
            .insert(salesVisits)
            .values({
              subjectType: normalized.subjectType,
              subjectId: normalized.subjectId,
              interactionType: "visit",
              employeeId: actor.employeeId,
              shopPhotoFileId: normalized.shopPhotoFileId,
              latitude: geo.latitude,
              longitude: geo.longitude,
              accuracyM: geo.accuracyM,
              locationFixAt: new Date(geo.fixAt),
              distanceM,
              outcome: normalized.outcome,
              remarks: normalized.remarks,
              nextVisitAt: normalized.nextVisitAt ? new Date(normalized.nextVisitAt) : null,
              clientKey,
              requestHash: reqHash,
              createdAt: now,
            })
            .returning(),
        );
      } catch (error) {
        if (isPgUniqueViolation(error, "sales_visits_employee_client_key_idx")) {
          const [winner] = await tx
            .select()
            .from(salesVisits)
            .where(
              and(
                eq(salesVisits.employeeId, actor.employeeId),
                eq(salesVisits.clientKey, clientKey),
              ),
            )
            .limit(1);
          if (winner) {
            if (winner.requestHash !== reqHash) {
              throw new ApplicationError(
                409,
                "IDEMPOTENCY_CONFLICT",
                "Client key reused with different request body",
                { reason: "SALES_VISIT_IDEMPOTENCY_RACE_MISMATCH" },
              );
            }
            const match = outcomes.get(winner.outcome);
            const outcomeLabel = match
              ? language === "hi" && match.labelHi
                ? match.labelHi
                : match.labelEn
              : winner.outcome;
            return { visit: winner, employee, outcomeLabel, replayed: true };
          }
        }
        throw error;
      }

      if (normalized.subjectType === "lead" && normalized.nextVisitAt) {
        await tx
          .update(salesLeads)
          .set({
            nextVisitAt: new Date(normalized.nextVisitAt),
            version: lead.version + 1,
            updatedAt: now,
          })
          .where(eq(salesLeads.id, lead.id));
      }

      const match = outcomes.get(normalized.outcome);
      const outcomeLabel = match
        ? language === "hi" && match.labelHi
          ? match.labelHi
          : match.labelEn
        : normalized.outcome;

      return { visit: inserted!, employee, outcomeLabel, replayed: false };
    });

    if (!result.replayed) {
      await audit({
        requestId: ctx.requestId,
        ip: ctx.ip,
        actorId: actor.employeeId,
        action: "sales.visit.create",
        meta: {
          visitId: result.visit.id,
          subjectType: result.visit.subjectType,
          subjectId: result.visit.subjectId,
          outcome: result.visit.outcome,
          distanceM: result.visit.distanceM,
        },
      });
    }

    return {
      visit: formatVisit(result.visit, result.employee, result.outcomeLabel),
      replayed: result.replayed,
    };
  }

  async function listVisits(
    viewerEmployeeId: string,
    query: {
      subjectType: VisitSubjectType;
      subjectId: string;
      cursor?: string;
      limit: number;
    },
    language: MessageLanguage,
    ctx: AuditContext,
  ) {
    const db = requireDb();

    const subjectPredicate =
      query.subjectType === "lead"
        ? eq(salesLeads.id, query.subjectId)
        : and(eq(salesLeads.agentId, query.subjectId), eq(salesLeads.status, "approved"));

    const [visibleSubject] = await db
      .select({ id: salesLeads.id })
      .from(salesLeads)
      .where(
        and(
          subjectPredicate,
          visibleEmployeePredicate(salesLeads.ownerEmployeeId, viewerEmployeeId),
        ),
      )
      .limit(1);

    if (!visibleSubject) {
      throw new ApplicationError(404, "SALES_VISIT_NOT_FOUND", "Subject not found", {
        reason: "SALES_VISIT_LIST_HIDDEN_OR_UNKNOWN",
      });
    }

    // The history of a joiner starts with the visits made while it was still a lead.
    const ofSubject = and(
      eq(salesVisits.subjectType, query.subjectType),
      eq(salesVisits.subjectId, query.subjectId),
    );
    const conditions = [
      query.subjectType === "joiner"
        ? or(
            ofSubject,
            and(eq(salesVisits.subjectType, "lead"), eq(salesVisits.subjectId, visibleSubject.id)),
          )
        : ofSubject,
    ];

    if (query.cursor) {
      const decoded = decodeCursor(query.cursor);
      conditions.push(
        sql`(${salesVisits.createdAt}, ${salesVisits.id}) < (${decoded.createdAt.toISOString()}::timestamptz, ${decoded.id}::uuid)`,
      );
    }

    const [rows, outcomes] = await Promise.all([
      db
        .select({
          visit: salesVisits,
          employeeName: salesEmployees.fullName,
          employeeCode: salesEmployees.employeeCode,
        })
        .from(salesVisits)
        .innerJoin(salesEmployees, eq(salesEmployees.id, salesVisits.employeeId))
        .where(and(...conditions))
        .orderBy(desc(salesVisits.createdAt), desc(salesVisits.id))
        .limit(query.limit + 1),
      loadOutcomeMap(db, false),
    ]);

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const lastRow = pageRows.at(-1);
    const nextCursor =
      hasMore && lastRow ? encodeCursor(lastRow.visit.createdAt, lastRow.visit.id) : null;

    await audit({
      requestId: ctx.requestId,
      ip: ctx.ip,
      actorId: viewerEmployeeId,
      action: "sales.visit.list",
      meta: {
        subjectType: query.subjectType,
        subjectId: query.subjectId,
        returned: pageRows.length,
        hasMore,
      },
    });

    return {
      limit: query.limit,
      nextCursor,
      items: pageRows.map((r) => {
        const match = outcomes.get(r.visit.outcome);
        const outcomeLabel = match
          ? language === "hi" && match.labelHi
            ? match.labelHi
            : match.labelEn
          : r.visit.outcome;
        return formatVisit(
          r.visit,
          { fullName: r.employeeName, employeeCode: r.employeeCode },
          outcomeLabel,
        );
      }),
    };
  }

  async function getVisitPhoto(viewerEmployeeId: string, visitId: string) {
    const db = requireDb();
    const [visit] = await db
      .select({
        id: salesVisits.id,
        subjectType: salesVisits.subjectType,
        subjectId: salesVisits.subjectId,
        shopPhotoFileId: salesVisits.shopPhotoFileId,
      })
      .from(salesVisits)
      .where(eq(salesVisits.id, visitId))
      .limit(1);

    if (!visit || visit.subjectType === "overdue_loan" || !visit.shopPhotoFileId) {
      throw new ApplicationError(404, "SALES_VISIT_NOT_FOUND", "Visit photo not found", {
        reason: "SALES_VISIT_PHOTO_HIDDEN_OR_UNKNOWN",
      });
    }

    const subjectPredicate =
      visit.subjectType === "lead"
        ? eq(salesLeads.id, visit.subjectId)
        : and(eq(salesLeads.agentId, visit.subjectId), eq(salesLeads.status, "approved"));

    const [visibleSubject] = await db
      .select({ id: salesLeads.id })
      .from(salesLeads)
      .where(
        and(
          subjectPredicate,
          visibleEmployeePredicate(salesLeads.ownerEmployeeId, viewerEmployeeId),
        ),
      )
      .limit(1);

    if (!visibleSubject) {
      throw new ApplicationError(404, "SALES_VISIT_NOT_FOUND", "Visit photo not found", {
        reason: "SALES_VISIT_PHOTO_SUBJECT_HIDDEN_OR_UNKNOWN",
      });
    }

    const [file] = await db
      .select({ mime: sdkFiles.mime, dataEnc: sdkFiles.dataEnc })
      .from(sdkFiles)
      .where(eq(sdkFiles.id, visit.shopPhotoFileId))
      .limit(1);

    if (!file || !file.dataEnc) {
      throw new ApplicationError(404, "SALES_VISIT_NOT_FOUND", "Shop photo not found", {
        reason: "SALES_VISIT_PHOTO_MISSING",
      });
    }

    const buffer = Buffer.from(unseal(keyring, file.dataEnc), "base64");
    return { mime: file.mime, buffer };
  }

  return {
    getVisitOptions,
    createVisit,
    listVisits,
    getVisitPhoto,
  };
}
