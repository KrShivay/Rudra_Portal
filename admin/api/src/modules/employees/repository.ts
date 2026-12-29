import { and, asc, desc, eq, ilike, inArray, or, sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  salesEmployeeHistory,
  salesEmployees,
  salesLeadEvents,
  salesLeads,
  salesLevels,
  salesOverdueLoanHistory,
  salesOverdueLoans,
  salesTailMappings,
} from "../../platform/db-schema.js";
import { backofficeRoles } from "../roles/schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { acquireHierarchyLock } from "../hierarchy/lock.js";
import { parseAndValidateEmployeeCsv, sha256Digest, type ResolvedImportRow } from "./import.js";
import { isValidCalendarDate, validateSingleEmployee, type SalesZone } from "./validation.js";

type Db = Database["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export function maskMobile(mobile: string): string {
  return `******${mobile.slice(-4)}`;
}

const mobileFields = new Set(["mobile", "alternateMobile"]);

/** History keeps full numbers in the database; the API shows only the last four digits. */
function maskHistory(changes: Record<string, unknown>): Record<string, unknown> {
  const mask = (value: unknown) => (typeof value === "string" ? maskMobile(value) : value);
  return Object.fromEntries(
    Object.entries(changes).map(([field, change]) => {
      if (!mobileFields.has(field)) return [field, change];
      const { old, new: next } = change as { old: unknown; new: unknown };
      return [field, { old: mask(old), new: mask(next) }];
    }),
  );
}

// Cursors carry milliseconds, but Postgres keeps microseconds. Sort and compare on the same
// precision, or rows created together (one import) are skipped between pages.
const cursorTime = (column: SQLWrapper) => sql`date_trunc('milliseconds', ${column})`;

function beforeCursor(cursor: string, time: SQLWrapper, idColumn: SQLWrapper) {
  const { t, id } = decodeCursor(cursor);
  return sql`(${cursorTime(time)}, ${idColumn}) < (${t.toISOString()}::timestamptz, ${id}::uuid)`;
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ t: createdAt.toISOString(), id }), "utf8").toString(
    "base64url",
  );
}

function decodeCursor(cursor: string): { t: Date; id: string } {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      t?: unknown;
      id?: unknown;
    };
    if (typeof parsed.t !== "string" || !z.uuid().safeParse(parsed.id).success) {
      throw new Error("invalid");
    }
    const t = new Date(parsed.t);
    if (Number.isNaN(t.getTime())) throw new Error("invalid");
    return { t, id: parsed.id as string };
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid pagination cursor", ["cursor"], {
      reason: "EMPLOYEES_INVALID_CURSOR",
      fieldErrors: { cursor: "FIELD_INVALID_CURSOR" },
    });
  }
}

const OPEN_LEAD_STATUSES = ["new", "onboarding_in_progress", "kyc_submitted", "rejected"] as const;

async function transferEmployeeLeads(
  tx: Tx,
  leavingEmployeeId: string,
  newOwnerId: string | undefined,
  context: AuditContext,
  reason: string,
): Promise<void> {
  const openLeads = await tx
    .select({ id: salesLeads.id, version: salesLeads.version })
    .from(salesLeads)
    .where(
      and(
        eq(salesLeads.ownerEmployeeId, leavingEmployeeId),
        inArray(salesLeads.status, [...OPEN_LEAD_STATUSES]),
      ),
    )
    .orderBy(asc(salesLeads.id))
    .for("update");

  if (openLeads.length === 0) return;
  if (!newOwnerId) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "A new owner is required while the employee has open leads",
      ["newOwnerId"],
      {
        reason: "EMPLOYEES_DEACTIVATE_NEW_OWNER_REQUIRED_FOR_LEADS",
        fieldErrors: { newOwnerId: "FIELD_NEW_OWNER_REQUIRED" },
      },
    );
  }

  const now = new Date();
  for (const lead of openLeads) {
    await tx
      .update(salesLeads)
      .set({
        ownerEmployeeId: newOwnerId,
        version: lead.version + 1,
        updatedAt: now,
      })
      .where(eq(salesLeads.id, lead.id));

    await tx.insert(salesLeadEvents).values({
      leadId: lead.id,
      eventType: "deactivation_transfer",
      actorType: "admin",
      actorAdminId: context.actor?.id ?? null,
      fromOwnerId: leavingEmployeeId,
      toOwnerId: newOwnerId,
      remark: reason,
      requestId: context.requestId,
      createdAt: now,
    });
  }
}

async function transferEmployeeOverdueLoans(
  tx: Tx,
  leavingEmployeeId: string,
  newOwnerId: string | undefined,
  context: AuditContext,
  reason: string,
): Promise<void> {
  const listedLoans = await tx
    .select()
    .from(salesOverdueLoans)
    .where(
      and(
        eq(salesOverdueLoans.assignedEmployeeId, leavingEmployeeId),
        eq(salesOverdueLoans.listed, true),
      ),
    )
    .orderBy(asc(salesOverdueLoans.id))
    .for("update");

  if (listedLoans.length === 0) return;
  if (!newOwnerId) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "A new owner is required while the employee has listed overdue loans",
      ["newOwnerId"],
      {
        reason: "EMPLOYEES_DEACTIVATE_NEW_OWNER_REQUIRED_FOR_OVERDUE",
        fieldErrors: { newOwnerId: "FIELD_NEW_OWNER_REQUIRED" },
      },
    );
  }

  const now = new Date();
  for (const loan of listedLoans) {
    await tx
      .update(salesOverdueLoans)
      .set({
        assignedEmployeeId: newOwnerId,
        version: loan.version + 1,
        updatedAt: now,
      })
      .where(eq(salesOverdueLoans.id, loan.id));

    await tx.insert(salesOverdueLoanHistory).values({
      overdueLoanId: loan.id,
      loanId: loan.loanId,
      batchId: null,
      eventType: "deactivation_transfer",
      customerName: loan.customerName,
      customerMobile: loan.customerMobile,
      customerType: loan.customerType,
      overdueAmountPaise: loan.overdueAmountPaise,
      dpd: loan.dpd,
      assignedEmployeeId: newOwnerId,
      asOfDate: loan.asOfDate,
      shopAddress: loan.shopAddress,
      pincode: loan.pincode,
      agentCode: loan.agentCode,
      agentId: loan.agentId,
      shopName: loan.shopName,
      alternateMobile: loan.alternateMobile,
      lender: loan.lender,
      loanAmountPaise: loan.loanAmountPaise,
      ediPaise: loan.ediPaise,
      disbursalDate: loan.disbursalDate,
      lastPaymentDate: loan.lastPaymentDate,
      latitude: loan.latitude,
      longitude: loan.longitude,
      listed: loan.listed,
      actorId: context.actor?.id ?? null,
      reason,
      requestId: context.requestId,
      createdAt: now,
    });
  }
}

async function loadValidationContext(tx: Pick<Db, "select">) {
  const [existingEmployees, levels, roles] = await Promise.all([
    tx
      .select({
        id: salesEmployees.id,
        employeeCode: salesEmployees.employeeCode,
        mobile: salesEmployees.mobile,
        email: salesEmployees.email,
        levelId: salesEmployees.levelId,
        managerId: salesEmployees.managerId,
        status: salesEmployees.status,
      })
      .from(salesEmployees),
    tx
      .select({
        id: salesLevels.id,
        label: salesLevels.label,
        rank: salesLevels.rank,
        requiresZone: salesLevels.requiresZone,
        requiresState: salesLevels.requiresState,
        status: salesLevels.status,
      })
      .from(salesLevels),
    tx
      .select({
        id: backofficeRoles.id,
        name: backofficeRoles.name,
        portal: backofficeRoles.portal,
        status: backofficeRoles.status,
      })
      .from(backofficeRoles),
  ]);
  return { existingEmployees, levels, roles };
}

export interface ListEmployeesQuery {
  search?: string;
  status?: "active" | "inactive";
  levelId?: string;
  zone?: SalesZone;
  managerId?: string;
  cursor?: string;
  limit?: number;
}

export interface CreateEmployeeInput {
  employeeCode: string;
  fullName: string;
  mobile: string;
  email: string;
  levelId: string;
  roleId: string;
  managerId: string | null;
  zone?: SalesZone | null;
  state?: string | null;
  dateOfJoining: string;
  workAddress: string;
  workCity: string;
  workPincode: string;
  district?: string | null;
  territory?: string | null;
  alternateMobile?: string | null;
  reason: string;
}

export interface EditEmployeeInput {
  employeeCode?: string;
  fullName?: string;
  mobile?: string;
  email?: string;
  levelId?: string;
  roleId?: string;
  managerId?: string | null;
  zone?: SalesZone | null;
  state?: string | null;
  dateOfJoining?: string;
  workAddress?: string;
  workCity?: string;
  workPincode?: string;
  district?: string | null;
  territory?: string | null;
  alternateMobile?: string | null;
  expectedVersion: number;
  reason: string;
}

export interface MoveEmployeeInput {
  managerId: string | null;
  expectedVersion: number;
  reason: string;
}

export interface DeactivateEmployeeInput {
  lastWorkingDate: string;
  newOwnerId: string;
  expectedVersion: number;
  reason: string;
}

export interface ReactivateEmployeeInput {
  expectedVersion: number;
  reason: string;
}

export function createEmployeesRepository(db: Db) {
  return {
    async list(query: ListEmployeesQuery) {
      const limit = Math.min(Math.max(query.limit ?? 25, 1), 100);
      const conditions = [];

      if (query.status) {
        conditions.push(eq(salesEmployees.status, query.status));
      }
      if (query.levelId) {
        conditions.push(eq(salesEmployees.levelId, query.levelId));
      }
      if (query.zone) {
        conditions.push(eq(salesEmployees.zone, query.zone));
      }
      if (query.managerId) {
        conditions.push(eq(salesEmployees.managerId, query.managerId));
      }
      if (query.search?.trim()) {
        const search = query.search.trim();
        const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
        conditions.push(
          or(
            ilike(salesEmployees.employeeCode, pattern),
            ilike(salesEmployees.fullName, pattern),
            // Whole number only: a partial match would reveal masked digits.
            eq(salesEmployees.mobile, search),
          )!,
        );
      }
      if (query.cursor) {
        conditions.push(beforeCursor(query.cursor, salesEmployees.createdAt, salesEmployees.id));
      }

      const rows = await db
        .select({
          id: salesEmployees.id,
          employeeCode: salesEmployees.employeeCode,
          fullName: salesEmployees.fullName,
          mobile: salesEmployees.mobile,
          email: salesEmployees.email,
          levelId: salesEmployees.levelId,
          levelLabel: salesLevels.label,
          levelRank: salesLevels.rank,
          roleId: salesEmployees.roleId,
          managerId: salesEmployees.managerId,
          zone: salesEmployees.zone,
          state: salesEmployees.state,
          status: salesEmployees.status,
          version: salesEmployees.version,
          createdAt: salesEmployees.createdAt,
        })
        .from(salesEmployees)
        .innerJoin(salesLevels, eq(salesLevels.id, salesEmployees.levelId))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(cursorTime(salesEmployees.createdAt)), desc(salesEmployees.id))
        .limit(limit + 1);

      const hasMore = rows.length > limit;
      const items = (hasMore ? rows.slice(0, limit) : rows).map(
        ({ mobile, createdAt, ...rest }) => ({
          ...rest,
          mobileMasked: maskMobile(mobile),
          createdAt: createdAt.toISOString(),
        }),
      );
      const last = hasMore ? rows[limit - 1] : undefined;
      return {
        items,
        nextCursor: last ? encodeCursor(last.createdAt, last.id) : null,
      };
    },

    async detail(context: AuditContext, id: string, canViewFullMobile: boolean) {
      const [row] = await db
        .select()
        .from(salesEmployees)
        .where(eq(salesEmployees.id, id))
        .limit(1);
      if (!row) {
        throw new ApplicationError(404, "NOT_FOUND", "Employee not found", undefined, {
          reason: "EMPLOYEES_DETAIL_NOT_FOUND",
        });
      }

      if (canViewFullMobile) {
        await appendAudit(db, context, "employee.detail_read", row.id);
      }

      return {
        id: row.id,
        employeeCode: row.employeeCode,
        fullName: row.fullName,
        mobileMasked: maskMobile(row.mobile),
        mobile: canViewFullMobile ? row.mobile : null,
        alternateMobile: canViewFullMobile ? row.alternateMobile : null,
        email: row.email,
        levelId: row.levelId,
        roleId: row.roleId,
        managerId: row.managerId,
        zone: row.zone,
        state: row.state,
        dateOfJoining: row.dateOfJoining,
        workAddress: row.workAddress,
        workCity: row.workCity,
        workPincode: row.workPincode,
        district: row.district,
        territory: row.territory,
        status: row.status,
        lastWorkingDate: row.lastWorkingDate,
        deactivationReason: row.deactivationReason,
        lastSignInAt: row.lastSignInAt?.toISOString() ?? null,
        generation: row.generation,
        version: row.version,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    },

    async history(id: string, query: { cursor?: string; limit?: number }) {
      const [emp] = await db
        .select({ id: salesEmployees.id })
        .from(salesEmployees)
        .where(eq(salesEmployees.id, id))
        .limit(1);
      if (!emp) {
        throw new ApplicationError(404, "NOT_FOUND", "Employee not found", undefined, {
          reason: "EMPLOYEES_HISTORY_NOT_FOUND",
        });
      }

      const limit = Math.min(Math.max(query.limit ?? 25, 1), 100);
      const conditions = [eq(salesEmployeeHistory.employeeId, id)];
      if (query.cursor) {
        conditions.push(
          beforeCursor(query.cursor, salesEmployeeHistory.createdAt, salesEmployeeHistory.id),
        );
      }

      const rows = await db
        .select()
        .from(salesEmployeeHistory)
        .where(and(...conditions))
        .orderBy(desc(cursorTime(salesEmployeeHistory.createdAt)), desc(salesEmployeeHistory.id))
        .limit(limit + 1);

      const hasMore = rows.length > limit;
      const items = (hasMore ? rows.slice(0, limit) : rows).map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        kind: r.kind,
        changes: maskHistory(r.changes as Record<string, unknown>),
        actorId: r.actorId,
        reason: r.reason,
        requestId: r.requestId,
        createdAt: r.createdAt.toISOString(),
      }));
      const last = hasMore ? rows[limit - 1] : undefined;
      return {
        items,
        nextCursor: last ? encodeCursor(last.createdAt, last.id) : null,
      };
    },

    async create(context: AuditContext, input: CreateEmployeeInput) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const { existingEmployees, levels, roles } = await loadValidationContext(tx);

        const candidate = {
          row: 1,
          mode: "create" as const,
          employeeCode: input.employeeCode.trim(),
          fullName: input.fullName.trim(),
          mobile: input.mobile.trim(),
          email: input.email.trim().toLowerCase(),
          levelId: input.levelId,
          roleId: input.roleId,
          managerId: input.managerId,
          zone: input.zone ?? null,
          state: input.state?.trim() || null,
          dateOfJoining: input.dateOfJoining,
          workAddress: input.workAddress.trim(),
          workCity: input.workCity.trim(),
          workPincode: input.workPincode.trim(),
          district: input.district?.trim() || null,
          territory: input.territory?.trim() || null,
          alternateMobile: input.alternateMobile?.trim() || null,
          status: "active" as const,
        };

        const fieldErrors = validateSingleEmployee({
          candidate,
          existingEmployees,
          levels,
          roles,
        });
        if (fieldErrors) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Employee validation failed",
            Object.keys(fieldErrors),
            {
              reason: "EMPLOYEES_CREATE_VALIDATION_FAILED",
              fieldErrors,
            },
          );
        }

        const [inserted] = await tx
          .insert(salesEmployees)
          .values({
            employeeCode: candidate.employeeCode,
            fullName: candidate.fullName,
            mobile: candidate.mobile,
            email: candidate.email,
            levelId: candidate.levelId,
            roleId: candidate.roleId,
            rolePortal: "sales",
            managerId: candidate.managerId,
            zone: candidate.zone,
            state: candidate.state,
            dateOfJoining: candidate.dateOfJoining,
            workAddress: candidate.workAddress,
            workCity: candidate.workCity,
            workPincode: candidate.workPincode,
            district: candidate.district,
            territory: candidate.territory,
            alternateMobile: candidate.alternateMobile,
            status: "active",
            createdBy: context.actor?.id ?? null,
            updatedBy: context.actor?.id ?? null,
          })
          .returning();

        await tx.insert(salesEmployeeHistory).values({
          employeeId: inserted!.id,
          kind: "create",
          changes: {
            employeeCode: { old: null, new: inserted!.employeeCode },
            fullName: { old: null, new: inserted!.fullName },
            mobile: { old: null, new: inserted!.mobile },
            email: { old: null, new: inserted!.email },
            levelId: { old: null, new: inserted!.levelId },
            roleId: { old: null, new: inserted!.roleId },
            managerId: { old: null, new: inserted!.managerId },
            zone: { old: null, new: inserted!.zone },
            state: { old: null, new: inserted!.state },
          },
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(tx, context, "employee.create", inserted!.id, input.reason);
        return inserted!;
      });
    },

    async edit(context: AuditContext, id: string, input: EditEmployeeInput) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const [current] = await tx
          .select()
          .from(salesEmployees)
          .where(eq(salesEmployees.id, id))
          .limit(1);
        if (!current) {
          throw new ApplicationError(404, "NOT_FOUND", "Employee not found", undefined, {
            reason: "EMPLOYEES_EDIT_NOT_FOUND",
          });
        }
        if (current.version !== input.expectedVersion) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Record was modified by another request",
            undefined,
            { reason: "EMPLOYEES_EDIT_STALE_VERSION" },
          );
        }
        if (
          input.employeeCode !== undefined &&
          input.employeeCode.trim().toLowerCase() !== current.employeeCode.toLowerCase()
        ) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Employee code cannot be changed",
            ["employeeCode"],
            {
              reason: "EMPLOYEES_CODE_IMMUTABLE",
              fieldErrors: { employeeCode: "FIELD_IMMUTABLE" },
            },
          );
        }

        const { existingEmployees, levels, roles } = await loadValidationContext(tx);
        const next = {
          fullName: input.fullName !== undefined ? input.fullName.trim() : current.fullName,
          mobile: input.mobile !== undefined ? input.mobile.trim() : current.mobile,
          email: input.email !== undefined ? input.email.trim().toLowerCase() : current.email,
          levelId: input.levelId !== undefined ? input.levelId : current.levelId,
          roleId: input.roleId !== undefined ? input.roleId : current.roleId,
          managerId: input.managerId !== undefined ? input.managerId : current.managerId,
          zone: input.zone !== undefined ? input.zone : current.zone,
          state: input.state !== undefined ? input.state?.trim() || null : current.state,
          dateOfJoining:
            input.dateOfJoining !== undefined ? input.dateOfJoining : current.dateOfJoining,
          workAddress:
            input.workAddress !== undefined ? input.workAddress.trim() : current.workAddress,
          workCity: input.workCity !== undefined ? input.workCity.trim() : current.workCity,
          workPincode:
            input.workPincode !== undefined ? input.workPincode.trim() : current.workPincode,
          district:
            input.district !== undefined ? input.district?.trim() || null : current.district,
          territory:
            input.territory !== undefined ? input.territory?.trim() || null : current.territory,
          alternateMobile:
            input.alternateMobile !== undefined
              ? input.alternateMobile?.trim() || null
              : current.alternateMobile,
        };

        const fieldErrors = validateSingleEmployee({
          candidate: {
            row: 1,
            mode: "edit",
            id: current.id,
            employeeCode: current.employeeCode,
            status: current.status,
            ...next,
          },
          existingEmployees,
          levels,
          roles,
        });
        if (fieldErrors) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Employee validation failed",
            Object.keys(fieldErrors),
            {
              reason: "EMPLOYEES_EDIT_VALIDATION_FAILED",
              fieldErrors,
            },
          );
        }

        const changes: Record<string, { old: unknown; new: unknown }> = {};
        for (const [k, v] of Object.entries(next)) {
          const prev = current[k as keyof typeof current];
          if (prev !== v) changes[k] = { old: prev ?? null, new: v ?? null };
        }

        const bumpGeneration = next.mobile !== current.mobile || next.roleId !== current.roleId;
        const now = new Date();
        const [updated] = await tx
          .update(salesEmployees)
          .set({
            ...next,
            generation: bumpGeneration ? current.generation + 1 : current.generation,
            version: current.version + 1,
            updatedBy: context.actor?.id ?? null,
            updatedAt: now,
          })
          .where(and(eq(salesEmployees.id, id), eq(salesEmployees.version, input.expectedVersion)))
          .returning();
        if (!updated) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Record was modified by another request",
            undefined,
            { reason: "EMPLOYEES_EDIT_CONCURRENT_VERSION" },
          );
        }

        await tx.insert(salesEmployeeHistory).values({
          employeeId: updated.id,
          kind: "update",
          changes,
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(tx, context, "employee.update", updated.id, input.reason);
        return updated;
      });
    },

    async move(context: AuditContext, id: string, input: MoveEmployeeInput) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const [current] = await tx
          .select()
          .from(salesEmployees)
          .where(eq(salesEmployees.id, id))
          .limit(1);
        if (!current) {
          throw new ApplicationError(404, "NOT_FOUND", "Employee not found", undefined, {
            reason: "EMPLOYEES_MOVE_NOT_FOUND",
          });
        }
        if (current.version !== input.expectedVersion) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Record was modified by another request",
            undefined,
            { reason: "EMPLOYEES_MOVE_STALE_VERSION" },
          );
        }

        const { existingEmployees, levels, roles } = await loadValidationContext(tx);
        const fieldErrors = validateSingleEmployee({
          candidate: {
            row: 1,
            mode: "edit",
            id: current.id,
            employeeCode: current.employeeCode,
            fullName: current.fullName,
            mobile: current.mobile,
            email: current.email,
            levelId: current.levelId,
            roleId: current.roleId,
            managerId: input.managerId,
            zone: current.zone,
            state: current.state,
            dateOfJoining: current.dateOfJoining,
            workAddress: current.workAddress,
            workCity: current.workCity,
            workPincode: current.workPincode,
            district: current.district,
            territory: current.territory,
            alternateMobile: current.alternateMobile,
            status: current.status,
          },
          existingEmployees,
          levels,
          roles,
        });
        // A move changes only the manager; other old problems are fixed with an edit.
        const managerError = fieldErrors?.managerId;
        if (managerError) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Employee validation failed",
            ["managerId"],
            {
              reason: "EMPLOYEES_MOVE_VALIDATION_FAILED",
              fieldErrors: { managerId: managerError },
            },
          );
        }

        const now = new Date();
        const [updated] = await tx
          .update(salesEmployees)
          .set({
            managerId: input.managerId,
            version: current.version + 1,
            updatedBy: context.actor?.id ?? null,
            updatedAt: now,
          })
          .where(and(eq(salesEmployees.id, id), eq(salesEmployees.version, input.expectedVersion)))
          .returning();
        if (!updated) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Record was modified by another request",
            undefined,
            { reason: "EMPLOYEES_MOVE_CONCURRENT_VERSION" },
          );
        }

        await tx.insert(salesEmployeeHistory).values({
          employeeId: updated.id,
          kind: "move",
          changes: { managerId: { old: current.managerId, new: input.managerId } },
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(tx, context, "employee.move", updated.id, input.reason);
        return updated;
      });
    },

    async deactivate(context: AuditContext, id: string, input: DeactivateEmployeeInput) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        // Lock leaving and new owner employee rows in ascending ID order before reading leads
        // to eliminate races with concurrent lead create/reopen and prevent deadlocks.
        const lockIds = [...new Set([id, ...(input.newOwnerId ? [input.newOwnerId] : [])])].sort();
        await tx
          .select({ id: salesEmployees.id })
          .from(salesEmployees)
          .where(inArray(salesEmployees.id, lockIds))
          .orderBy(asc(salesEmployees.id))
          .for("update");
        const [current] = await tx
          .select()
          .from(salesEmployees)
          .where(eq(salesEmployees.id, id))
          .limit(1);
        if (!current) {
          throw new ApplicationError(404, "NOT_FOUND", "Employee not found", undefined, {
            reason: "EMPLOYEES_DEACTIVATE_NOT_FOUND",
          });
        }
        if (current.version !== input.expectedVersion) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Record was modified by another request",
            undefined,
            { reason: "EMPLOYEES_DEACTIVATE_STALE_VERSION" },
          );
        }
        if (current.status !== "active") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Employee is already inactive",
            ["status"],
            {
              reason: "EMPLOYEES_ALREADY_INACTIVE",
              fieldErrors: { status: "FIELD_ALREADY_INACTIVE" },
            },
          );
        }

        if (input.newOwnerId === id) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "New owner cannot be the leaving employee",
            ["newOwnerId"],
            {
              reason: "EMPLOYEES_DEACTIVATE_SELF_OWNER",
              fieldErrors: { newOwnerId: "FIELD_NEW_OWNER_INVALID" },
            },
          );
        }

        if (
          !isValidCalendarDate(input.lastWorkingDate) ||
          input.lastWorkingDate < current.dateOfJoining
        ) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Last working date must be a real date on or after the joining date",
            ["lastWorkingDate"],
            {
              reason: "EMPLOYEES_DEACTIVATE_DATE_INVALID",
              fieldErrors: { lastWorkingDate: "FIELD_INVALID_DATE" },
            },
          );
        }

        const { existingEmployees, levels, roles } = await loadValidationContext(tx);
        const empById = new Map(existingEmployees.map((e) => [e.id, e]));
        const levelById = new Map(levels.map((l) => [l.id, l]));

        const newOwner = empById.get(input.newOwnerId);
        if (!newOwner || newOwner.status !== "active") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "New owner must be an active employee",
            ["newOwnerId"],
            {
              reason: "EMPLOYEES_DEACTIVATE_OWNER_INACTIVE",
              fieldErrors: { newOwnerId: "FIELD_NEW_OWNER_INVALID" },
            },
          );
        }

        // Everyone else is below the top person, so their new owner takes over the top position.
        const succeedsTop = current.managerId === null;

        // Otherwise the new owner must not be inside the leaving employee's subtree (a loop).
        let walk: string | null = succeedsTop ? null : newOwner.managerId;
        let steps = 0;
        while (walk && steps <= empById.size + 1) {
          if (walk === id) {
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              "New owner cannot be inside the leaving employee's subtree",
              ["newOwnerId"],
              {
                reason: "EMPLOYEES_DEACTIVATE_OWNER_IN_SUBTREE",
                fieldErrors: { newOwnerId: "FIELD_HIERARCHY_LOOP" },
              },
            );
          }
          walk = empById.get(walk)?.managerId ?? null;
          steps += 1;
        }

        const newOwnerLevel = levelById.get(succeedsTop ? current.levelId : newOwner.levelId);
        const directReports = existingEmployees.filter(
          (e) => e.managerId === id && e.status === "active" && e.id !== newOwner.id,
        );
        for (const report of directReports) {
          const reportLevel = levelById.get(report.levelId);
          if (!newOwnerLevel || !reportLevel || newOwnerLevel.rank >= reportLevel.rank) {
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              "New owner must be at a higher level than every direct report",
              ["newOwnerId"],
              {
                reason: "EMPLOYEES_DEACTIVATE_OWNER_LEVEL_TOO_LOW",
                fieldErrors: { newOwnerId: "FIELD_MANAGER_LEVEL_INVALID" },
              },
            );
          }
        }

        const [successor] = succeedsTop
          ? await tx.select().from(salesEmployees).where(eq(salesEmployees.id, newOwner.id))
          : [];
        if (
          successor &&
          validateSingleEmployee({
            candidate: {
              ...successor,
              row: 1,
              mode: "edit",
              levelId: current.levelId,
              managerId: null,
            },
            existingEmployees: existingEmployees.map((e) =>
              e.id === id ? { ...e, status: "inactive" as const } : e,
            ),
            levels,
            roles,
          })
        ) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "New owner cannot take over the top position",
            ["newOwnerId"],
            {
              reason: "EMPLOYEES_DEACTIVATE_SUCCESSOR_INVALID",
              fieldErrors: { newOwnerId: "FIELD_NEW_OWNER_INVALID" },
            },
          );
        }

        const now = new Date();
        // Move direct reports to new owner and record history for each.
        for (const report of directReports) {
          await tx
            .update(salesEmployees)
            .set({
              managerId: input.newOwnerId,
              version: sql`${salesEmployees.version} + 1`,
              updatedBy: context.actor?.id ?? null,
              updatedAt: now,
            })
            .where(eq(salesEmployees.id, report.id));

          await tx.insert(salesEmployeeHistory).values({
            employeeId: report.id,
            kind: "move",
            changes: { managerId: { old: id, new: input.newOwnerId } },
            actorId: context.actor?.id ?? null,
            reason: input.reason,
            requestId: context.requestId,
          });
        }

        // Remove active tail mappings from and to the leaving employee (rows stay).
        await tx
          .update(salesTailMappings)
          .set({
            status: "removed",
            removedBy: context.actor?.id ?? null,
            removedAt: now,
            reason: input.reason,
          })
          .where(
            and(
              eq(salesTailMappings.status, "active"),
              or(
                eq(salesTailMappings.viewerEmployeeId, id),
                eq(salesTailMappings.targetEmployeeId, id),
              ),
            ),
          );

        await transferEmployeeLeads(tx, id, input.newOwnerId, context, input.reason);
        await transferEmployeeOverdueLoans(tx, id, input.newOwnerId, context, input.reason);

        const [updated] = await tx
          .update(salesEmployees)
          .set({
            status: "inactive",
            lastWorkingDate: input.lastWorkingDate,
            deactivationReason: input.reason,
            generation: current.generation + 1,
            version: current.version + 1,
            updatedBy: context.actor?.id ?? null,
            updatedAt: now,
          })
          .where(and(eq(salesEmployees.id, id), eq(salesEmployees.version, input.expectedVersion)))
          .returning();
        if (!updated) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Record was modified by another request",
            undefined,
            { reason: "EMPLOYEES_DEACTIVATE_CONCURRENT_VERSION" },
          );
        }

        // After the leaver is inactive: only one active employee may be at the top.
        if (successor) {
          await tx
            .update(salesEmployees)
            .set({
              levelId: current.levelId,
              managerId: null,
              version: successor.version + 1,
              updatedBy: context.actor?.id ?? null,
              updatedAt: now,
            })
            .where(eq(salesEmployees.id, successor.id));
          await tx.insert(salesEmployeeHistory).values({
            employeeId: successor.id,
            kind: "update",
            changes: {
              levelId: { old: successor.levelId, new: current.levelId },
              managerId: { old: successor.managerId, new: null },
            },
            actorId: context.actor?.id ?? null,
            reason: input.reason,
            requestId: context.requestId,
          });
        }

        await tx.insert(salesEmployeeHistory).values({
          employeeId: updated.id,
          kind: "deactivate",
          changes: {
            status: { old: "active", new: "inactive" },
            lastWorkingDate: { old: current.lastWorkingDate, new: input.lastWorkingDate },
            newOwnerId: { old: null, new: input.newOwnerId },
            movedReportsCount: directReports.length,
          },
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(tx, context, "employee.deactivate", updated.id, input.reason, undefined, {
          newOwnerId: input.newOwnerId,
          movedReportsCount: directReports.length,
        });
        return updated;
      });
    },

    async reactivate(context: AuditContext, id: string, input: ReactivateEmployeeInput) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const [current] = await tx
          .select()
          .from(salesEmployees)
          .where(eq(salesEmployees.id, id))
          .limit(1);
        if (!current) {
          throw new ApplicationError(404, "NOT_FOUND", "Employee not found", undefined, {
            reason: "EMPLOYEES_REACTIVATE_NOT_FOUND",
          });
        }
        if (current.version !== input.expectedVersion) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Record was modified by another request",
            undefined,
            { reason: "EMPLOYEES_REACTIVATE_STALE_VERSION" },
          );
        }
        if (current.status !== "inactive") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Employee is already active",
            ["status"],
            {
              reason: "EMPLOYEES_ALREADY_ACTIVE",
              fieldErrors: { status: "FIELD_ALREADY_ACTIVE" },
            },
          );
        }

        const { existingEmployees, levels, roles } = await loadValidationContext(tx);
        const fieldErrors = validateSingleEmployee({
          candidate: {
            row: 1,
            mode: "edit",
            id: current.id,
            employeeCode: current.employeeCode,
            fullName: current.fullName,
            mobile: current.mobile,
            email: current.email,
            levelId: current.levelId,
            roleId: current.roleId,
            managerId: current.managerId,
            zone: current.zone,
            state: current.state,
            dateOfJoining: current.dateOfJoining,
            workAddress: current.workAddress,
            workCity: current.workCity,
            workPincode: current.workPincode,
            district: current.district,
            territory: current.territory,
            alternateMobile: current.alternateMobile,
            status: "active",
          },
          existingEmployees,
          levels,
          roles,
        });
        if (fieldErrors) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Employee validation failed",
            Object.keys(fieldErrors),
            {
              reason: "EMPLOYEES_REACTIVATE_VALIDATION_FAILED",
              fieldErrors,
            },
          );
        }

        const now = new Date();
        const [updated] = await tx
          .update(salesEmployees)
          .set({
            status: "active",
            lastWorkingDate: null,
            deactivationReason: null,
            generation: current.generation + 1,
            version: current.version + 1,
            updatedBy: context.actor?.id ?? null,
            updatedAt: now,
          })
          .where(and(eq(salesEmployees.id, id), eq(salesEmployees.version, input.expectedVersion)))
          .returning();
        if (!updated) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Record was modified by another request",
            undefined,
            { reason: "EMPLOYEES_REACTIVATE_CONCURRENT_VERSION" },
          );
        }

        await tx.insert(salesEmployeeHistory).values({
          employeeId: updated.id,
          kind: "reactivate",
          changes: {
            status: { old: "inactive", new: "active" },
            lastWorkingDate: { old: current.lastWorkingDate, new: null },
            deactivationReason: { old: current.deactivationReason, new: null },
          },
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(tx, context, "employee.reactivate", updated.id, input.reason);
        return updated;
      });
    },

    async previewImport(csv: string) {
      const { existingEmployees, levels, roles } = await loadValidationContext(db);
      const preview = parseAndValidateEmployeeCsv({
        csv,
        existingEmployees,
        levels,
        roles,
      });
      return {
        digest: preview.digest,
        totalRows: preview.totalRows,
        validRows: preview.validRows,
        errorRows: preview.errorRows,
        tailMappingCount: preview.tailMappingCount,
        valid: preview.valid,
        totalErrors: preview.totalErrors,
        errorsTruncated: preview.errorsTruncated,
        errors: preview.errors,
      };
    },

    async commitImport(
      context: AuditContext,
      input: { csv: string; digest: string; reason: string },
    ) {
      if (sha256Digest(input.csv) !== input.digest) {
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "File digest does not match the uploaded CSV",
          ["digest"],
          {
            reason: "EMPLOYEES_IMPORT_DIGEST_MISMATCH",
            fieldErrors: { digest: "FIELD_DIGEST_MISMATCH" },
          },
        );
      }

      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const { existingEmployees, levels, roles } = await loadValidationContext(tx);
        const preview = parseAndValidateEmployeeCsv({
          csv: input.csv,
          existingEmployees,
          levels,
          roles,
        });
        if (!preview.valid) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            `Employee import validation failed (${preview.errorRows} invalid row(s))`,
            ["csv"],
            {
              reason: "EMPLOYEES_IMPORT_VALIDATION_FAILED",
              fieldErrors: { csv: "FIELD_IMPORT_VALIDATION_FAILED" },
            },
          );
        }

        // Topological wave sort so every manager exists in DB before their reports are inserted.
        const waves: ResolvedImportRow[][] = [];
        const remaining = [...preview.resolvedRows];
        const insertedSyntheticIds = new Set<string>();
        while (remaining.length > 0) {
          const wave: ResolvedImportRow[] = [];
          const nextRemaining: ResolvedImportRow[] = [];
          for (const row of remaining) {
            if (!row.managerInFile || (row.managerId && insertedSyntheticIds.has(row.managerId))) {
              wave.push(row);
            } else {
              nextRemaining.push(row);
            }
          }
          if (wave.length === 0) {
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              "Employee import contains an unresolved hierarchy cycle",
              ["csv"],
              {
                reason: "EMPLOYEES_IMPORT_CYCLE_DETECTED",
                fieldErrors: { csv: "FIELD_IMPORT_VALIDATION_FAILED" },
              },
            );
          }
          waves.push(wave);
          for (const row of wave) {
            insertedSyntheticIds.add(row.syntheticId);
          }
          remaining.length = 0;
          remaining.push(...nextRemaining);
        }

        const BATCH_SIZE = 500;
        const realIdBySynthetic = new Map<string, string>();
        const actorId = context.actor?.id ?? null;
        const historyRows: Array<typeof salesEmployeeHistory.$inferInsert> = [];

        for (const wave of waves) {
          for (let offset = 0; offset < wave.length; offset += BATCH_SIZE) {
            const chunk = wave.slice(offset, offset + BATCH_SIZE);
            const inserted = await tx
              .insert(salesEmployees)
              .values(
                chunk.map((row) => ({
                  employeeCode: row.employeeCode,
                  fullName: row.fullName,
                  mobile: row.mobile,
                  email: row.email,
                  levelId: row.levelId,
                  roleId: row.roleId,
                  rolePortal: "sales",
                  managerId: row.managerInFile
                    ? (realIdBySynthetic.get(row.managerId!) ?? null)
                    : row.managerId,
                  zone: row.zone,
                  state: row.state,
                  dateOfJoining: row.dateOfJoining,
                  workAddress: row.workAddress,
                  workCity: row.workCity,
                  workPincode: row.workPincode,
                  district: row.district,
                  territory: row.territory,
                  alternateMobile: row.alternateMobile,
                  status: "active" as const,
                  createdBy: actorId,
                  updatedBy: actorId,
                })),
              )
              .returning({
                id: salesEmployees.id,
                employeeCode: salesEmployees.employeeCode,
                fullName: salesEmployees.fullName,
                mobile: salesEmployees.mobile,
                email: salesEmployees.email,
                levelId: salesEmployees.levelId,
                roleId: salesEmployees.roleId,
                managerId: salesEmployees.managerId,
                zone: salesEmployees.zone,
                state: salesEmployees.state,
              });

            // RETURNING does not promise the order of VALUES.
            const savedByCode = new Map(inserted.map((row) => [row.employeeCode, row]));
            for (const source of chunk) {
              const saved = savedByCode.get(source.employeeCode)!;
              realIdBySynthetic.set(source.syntheticId, saved.id);
              historyRows.push({
                employeeId: saved.id,
                kind: "create",
                changes: {
                  employeeCode: { old: null, new: saved.employeeCode },
                  fullName: { old: null, new: saved.fullName },
                  mobile: { old: null, new: saved.mobile },
                  email: { old: null, new: saved.email },
                  levelId: { old: null, new: saved.levelId },
                  roleId: { old: null, new: saved.roleId },
                  managerId: { old: null, new: saved.managerId },
                  zone: { old: null, new: saved.zone },
                  state: { old: null, new: saved.state },
                  source: "import",
                },
                actorId,
                reason: input.reason,
                requestId: context.requestId,
              });
            }
          }
        }

        for (let offset = 0; offset < historyRows.length; offset += BATCH_SIZE) {
          await tx
            .insert(salesEmployeeHistory)
            .values(historyRows.slice(offset, offset + BATCH_SIZE));
        }

        const tailValues: Array<typeof salesTailMappings.$inferInsert> = [];
        for (const row of preview.resolvedRows) {
          if (row.tailTargetIds.length === 0) continue;
          const viewerEmployeeId = realIdBySynthetic.get(row.syntheticId)!;
          for (const targetRef of row.tailTargetIds) {
            const targetEmployeeId = realIdBySynthetic.get(targetRef) ?? targetRef;
            tailValues.push({
              viewerEmployeeId,
              targetEmployeeId,
              status: "active",
              createdBy: actorId,
              reason: input.reason,
            });
          }
        }

        const tailHistoryRows: Array<typeof salesEmployeeHistory.$inferInsert> = [];
        for (let offset = 0; offset < tailValues.length; offset += BATCH_SIZE) {
          const insertedTails = await tx
            .insert(salesTailMappings)
            .values(tailValues.slice(offset, offset + BATCH_SIZE))
            .returning({
              id: salesTailMappings.id,
              viewerEmployeeId: salesTailMappings.viewerEmployeeId,
              targetEmployeeId: salesTailMappings.targetEmployeeId,
            });
          for (const tail of insertedTails) {
            tailHistoryRows.push({
              employeeId: tail.viewerEmployeeId,
              kind: "tail_mapping_add",
              changes: {
                tailMappingId: tail.id,
                targetEmployeeId: tail.targetEmployeeId,
                source: "import",
              },
              actorId,
              reason: input.reason,
              requestId: context.requestId,
            });
          }
        }

        for (let offset = 0; offset < tailHistoryRows.length; offset += BATCH_SIZE) {
          await tx
            .insert(salesEmployeeHistory)
            .values(tailHistoryRows.slice(offset, offset + BATCH_SIZE));
        }

        await appendAudit(tx, context, "employee.import", undefined, input.reason, undefined, {
          createdCount: preview.resolvedRows.length,
          tailMappingCount: tailValues.length,
          digest: input.digest,
        });

        return {
          createdCount: preview.resolvedRows.length,
          tailMappingCount: tailValues.length,
          digest: input.digest,
        };
      });
    },
  };
}
