import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  salesEmployeeHistory,
  salesEmployees,
  salesLevelHistory,
  salesLevels,
  salesTailMappings,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { maskMobile } from "../employees/repository.js";
import { acquireHierarchyLock } from "./lock.js";

type Db = Database["db"];

function formatAffectedCodes(codes: readonly string[]): string {
  const shown = codes.slice(0, 20);
  const suffix = codes.length > 20 ? `, and ${codes.length - 20} more` : "";
  return `${codes.length} active employee(s) affected: ${shown.join(", ")}${suffix}`;
}

export function createHierarchyRepository(db: Db) {
  return {
    async listLevels() {
      const rows = await db
        .select()
        .from(salesLevels)
        .orderBy(asc(salesLevels.status), asc(salesLevels.rank), asc(salesLevels.label));
      return rows.map((r) => ({
        id: r.id,
        label: r.label,
        rank: r.rank,
        requiresZone: r.requiresZone,
        requiresState: r.requiresState,
        status: r.status,
        version: r.version,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      }));
    },

    async createLevel(
      context: AuditContext,
      input: { label: string; requiresZone: boolean; requiresState: boolean; reason: string },
    ) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const label = input.label.trim();
        const activeLevels = await tx
          .select()
          .from(salesLevels)
          .where(eq(salesLevels.status, "active"))
          .orderBy(asc(salesLevels.rank));

        if (activeLevels.some((l) => l.label.toLowerCase() === label.toLowerCase())) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "An active level with this label already exists",
            ["label"],
            {
              reason: "HIERARCHY_LEVEL_CREATE_LABEL_EXISTS",
              fieldErrors: { label: "FIELD_LEVEL_LABEL_EXISTS" },
            },
          );
        }

        const nextRank = activeLevels.length ? Math.max(...activeLevels.map((l) => l.rank)) + 1 : 1;

        const [inserted] = await tx
          .insert(salesLevels)
          .values({
            label,
            rank: nextRank,
            requiresZone: input.requiresZone,
            requiresState: input.requiresState,
            status: "active",
          })
          .returning();

        await tx.insert(salesLevelHistory).values({
          levelId: inserted!.id,
          kind: "create",
          changes: {
            label: { old: null, new: inserted!.label },
            rank: { old: null, new: inserted!.rank },
            requiresZone: { old: null, new: inserted!.requiresZone },
            requiresState: { old: null, new: inserted!.requiresState },
          },
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(tx, context, "hierarchy.level.create", inserted!.id, input.reason);
        return inserted!;
      });
    },

    async updateLevel(
      context: AuditContext,
      id: string,
      input: {
        label?: string;
        requiresZone?: boolean;
        requiresState?: boolean;
        expectedVersion: number;
        reason: string;
      },
    ) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const [current] = await tx
          .select()
          .from(salesLevels)
          .where(eq(salesLevels.id, id))
          .limit(1);
        if (!current) {
          throw new ApplicationError(404, "NOT_FOUND", "Level not found", undefined, {
            reason: "HIERARCHY_LEVEL_NOT_FOUND",
          });
        }
        if (current.version !== input.expectedVersion) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Level was modified by another request",
            undefined,
            { reason: "HIERARCHY_LEVEL_STALE_VERSION" },
          );
        }
        if (current.status !== "active") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Retired levels cannot be edited",
            ["status"],
            {
              reason: "HIERARCHY_LEVEL_RETIRED",
              fieldErrors: { status: "FIELD_LEVEL_RETIRED" },
            },
          );
        }

        const nextLabel = input.label !== undefined ? input.label.trim() : current.label;
        const nextZone = input.requiresZone ?? current.requiresZone;
        const nextState = input.requiresState ?? current.requiresState;

        if (nextLabel.toLowerCase() !== current.label.toLowerCase()) {
          const activeLevels = await tx
            .select({ id: salesLevels.id, label: salesLevels.label })
            .from(salesLevels)
            .where(eq(salesLevels.status, "active"));
          if (
            activeLevels.some(
              (l) => l.id !== id && l.label.toLowerCase() === nextLabel.toLowerCase(),
            )
          ) {
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              "An active level with this label already exists",
              ["label"],
              {
                reason: "HIERARCHY_LEVEL_UPDATE_LABEL_EXISTS",
                fieldErrors: { label: "FIELD_LEVEL_LABEL_EXISTS" },
              },
            );
          }
        }

        // Check active employees at this level if flags tighten.
        if (nextZone && !current.requiresZone) {
          const invalid = await tx
            .select({ employeeCode: salesEmployees.employeeCode })
            .from(salesEmployees)
            .where(
              and(
                eq(salesEmployees.levelId, id),
                eq(salesEmployees.status, "active"),
                isNull(salesEmployees.zone),
              ),
            )
            .orderBy(asc(salesEmployees.employeeCode));
          if (invalid.length > 0) {
            const codes = invalid.map((r) => r.employeeCode);
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              `Cannot require zone: ${formatAffectedCodes(codes)}`,
              ["requiresZone"],
              {
                reason: "HIERARCHY_LEVEL_ZONE_FLAG_BREAKS_EMPLOYEES",
                fieldErrors: { requiresZone: "FIELD_LEVEL_EMPLOYEES_INVALID" },
              },
            );
          }
        }

        if (nextState && !current.requiresState) {
          const invalid = await tx
            .select({ employeeCode: salesEmployees.employeeCode })
            .from(salesEmployees)
            .where(
              and(
                eq(salesEmployees.levelId, id),
                eq(salesEmployees.status, "active"),
                sql`(${salesEmployees.state} IS NULL OR length(trim(${salesEmployees.state})) = 0)`,
              ),
            )
            .orderBy(asc(salesEmployees.employeeCode));
          if (invalid.length > 0) {
            const codes = invalid.map((r) => r.employeeCode);
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              `Cannot require state: ${formatAffectedCodes(codes)}`,
              ["requiresState"],
              {
                reason: "HIERARCHY_LEVEL_STATE_FLAG_BREAKS_EMPLOYEES",
                fieldErrors: { requiresState: "FIELD_LEVEL_EMPLOYEES_INVALID" },
              },
            );
          }
        }

        const changes: Record<string, { old: unknown; new: unknown }> = {};
        if (nextLabel !== current.label) changes.label = { old: current.label, new: nextLabel };
        if (nextZone !== current.requiresZone)
          changes.requiresZone = { old: current.requiresZone, new: nextZone };
        if (nextState !== current.requiresState)
          changes.requiresState = { old: current.requiresState, new: nextState };

        const now = new Date();
        const [updated] = await tx
          .update(salesLevels)
          .set({
            label: nextLabel,
            requiresZone: nextZone,
            requiresState: nextState,
            version: current.version + 1,
            updatedAt: now,
          })
          .where(and(eq(salesLevels.id, id), eq(salesLevels.version, input.expectedVersion)))
          .returning();
        if (!updated) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Level was modified by another request",
            undefined,
            { reason: "HIERARCHY_LEVEL_CONCURRENT_VERSION" },
          );
        }

        await tx.insert(salesLevelHistory).values({
          levelId: updated.id,
          kind: "update",
          changes,
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(tx, context, "hierarchy.level.update", updated.id, input.reason);
        return updated;
      });
    },

    async reorderLevels(
      context: AuditContext,
      input: { items: ReadonlyArray<{ id: string; expectedVersion: number }>; reason: string },
    ) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const activeLevels = await tx
          .select()
          .from(salesLevels)
          .where(eq(salesLevels.status, "active"))
          .orderBy(asc(salesLevels.rank));

        const activeById = new Map(activeLevels.map((l) => [l.id, l]));
        const seen = new Set<string>();
        for (const item of input.items) {
          if (seen.has(item.id) || !activeById.has(item.id)) {
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              "Reorder must list every active level exactly once",
              ["items"],
              {
                reason: "HIERARCHY_REORDER_INVALID_LEVEL_SET",
                fieldErrors: { items: "FIELD_REORDER_INVALID_SET" },
              },
            );
          }
          seen.add(item.id);
        }
        if (seen.size !== activeLevels.length) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Reorder must include all active levels",
            ["items"],
            {
              reason: "HIERARCHY_REORDER_MISSING_LEVELS",
              fieldErrors: { items: "FIELD_REORDER_INVALID_SET" },
            },
          );
        }

        for (const item of input.items) {
          const current = activeById.get(item.id)!;
          if (current.version !== item.expectedVersion) {
            throw new ApplicationError(
              409,
              "VERSION_CONFLICT",
              "One or more levels were modified by another request",
              undefined,
              { reason: "HIERARCHY_REORDER_STALE_VERSION" },
            );
          }
        }

        const newRankById = new Map<string, number>();
        input.items.forEach((item, idx) => {
          newRankById.set(item.id, idx + 1);
        });

        // Validate every active employee's manager relationship under the new ranks.
        const activeEmps = await tx
          .select({
            id: salesEmployees.id,
            employeeCode: salesEmployees.employeeCode,
            levelId: salesEmployees.levelId,
            managerId: salesEmployees.managerId,
          })
          .from(salesEmployees)
          .where(eq(salesEmployees.status, "active"))
          .orderBy(asc(salesEmployees.employeeCode));

        const empById = new Map(activeEmps.map((e) => [e.id, e]));
        const invalidCodes: string[] = [];
        for (const emp of activeEmps) {
          const empRank = newRankById.get(emp.levelId);
          if (empRank === undefined) {
            invalidCodes.push(emp.employeeCode);
            continue;
          }
          if (empRank === 1) {
            if (emp.managerId !== null) invalidCodes.push(emp.employeeCode);
          } else {
            if (emp.managerId === null) {
              invalidCodes.push(emp.employeeCode);
              continue;
            }
            const manager = empById.get(emp.managerId);
            const mgrRank = manager ? newRankById.get(manager.levelId) : undefined;
            if (mgrRank === undefined || mgrRank >= empRank) {
              invalidCodes.push(emp.employeeCode);
            }
          }
        }

        if (invalidCodes.length > 0) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            `Cannot reorder levels: ${formatAffectedCodes(invalidCodes)}`,
            ["items"],
            {
              reason: "HIERARCHY_REORDER_BREAKS_EMPLOYEES",
              fieldErrors: { items: "FIELD_LEVEL_EMPLOYEES_INVALID" },
            },
          );
        }

        const now = new Date();
        // Shift ranks temporarily above 1,000,000 to avoid unique index collision during swap.
        await tx
          .update(salesLevels)
          .set({ rank: sql`${salesLevels.rank} + 1000000` })
          .where(eq(salesLevels.status, "active"));

        const updatedLevels = [];
        for (const item of input.items) {
          const current = activeById.get(item.id)!;
          const nextRank = newRankById.get(item.id)!;
          const [updated] = await tx
            .update(salesLevels)
            .set({
              rank: nextRank,
              version: current.version + 1,
              updatedAt: now,
            })
            .where(eq(salesLevels.id, item.id))
            .returning();
          updatedLevels.push(updated!);

          if (current.rank !== nextRank) {
            await tx.insert(salesLevelHistory).values({
              levelId: item.id,
              kind: "reorder",
              changes: { rank: { old: current.rank, new: nextRank } },
              actorId: context.actor?.id ?? null,
              reason: input.reason,
              requestId: context.requestId,
            });
          }
        }

        await appendAudit(
          tx,
          context,
          "hierarchy.level.reorder",
          undefined,
          input.reason,
          undefined,
          {
            count: updatedLevels.length,
          },
        );
        return updatedLevels.sort((a, b) => a.rank - b.rank);
      });
    },

    async retireLevel(
      context: AuditContext,
      id: string,
      input: { expectedVersion: number; reason: string },
    ) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const activeLevels = await tx
          .select()
          .from(salesLevels)
          .where(eq(salesLevels.status, "active"))
          .orderBy(asc(salesLevels.rank));

        const [current] = await tx
          .select()
          .from(salesLevels)
          .where(eq(salesLevels.id, id))
          .limit(1);
        if (!current) {
          throw new ApplicationError(404, "NOT_FOUND", "Level not found", undefined, {
            reason: "HIERARCHY_LEVEL_RETIRE_NOT_FOUND",
          });
        }
        if (current.version !== input.expectedVersion) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Level was modified by another request",
            undefined,
            { reason: "HIERARCHY_LEVEL_RETIRE_STALE_VERSION" },
          );
        }
        if (current.status !== "active") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Level is already retired",
            ["status"],
            {
              reason: "HIERARCHY_LEVEL_ALREADY_RETIRED",
              fieldErrors: { status: "FIELD_LEVEL_RETIRED" },
            },
          );
        }

        const minRank = activeLevels.length ? Math.min(...activeLevels.map((l) => l.rank)) : 1;
        if (current.rank === minRank) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "The top level cannot be retired",
            ["id"],
            {
              reason: "HIERARCHY_TOP_LEVEL_CANNOT_RETIRE",
              fieldErrors: { id: "FIELD_TOP_LEVEL_PROTECTED" },
            },
          );
        }

        const users = await tx
          .select({ employeeCode: salesEmployees.employeeCode })
          .from(salesEmployees)
          .where(and(eq(salesEmployees.levelId, id), eq(salesEmployees.status, "active")))
          .orderBy(asc(salesEmployees.employeeCode));
        if (users.length > 0) {
          const codes = users.map((u) => u.employeeCode);
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            `Cannot retire level while active employees use it: ${formatAffectedCodes(codes)}`,
            ["id"],
            {
              reason: "HIERARCHY_LEVEL_IN_USE",
              fieldErrors: { id: "FIELD_LEVEL_IN_USE" },
            },
          );
        }

        const now = new Date();
        const [updated] = await tx
          .update(salesLevels)
          .set({
            status: "retired",
            version: current.version + 1,
            updatedAt: now,
          })
          .where(and(eq(salesLevels.id, id), eq(salesLevels.version, input.expectedVersion)))
          .returning();
        if (!updated) {
          throw new ApplicationError(
            409,
            "VERSION_CONFLICT",
            "Level was modified by another request",
            undefined,
            { reason: "HIERARCHY_LEVEL_RETIRE_CONCURRENT_VERSION" },
          );
        }

        await tx.insert(salesLevelHistory).values({
          levelId: updated.id,
          kind: "retire",
          changes: { status: { old: "active", new: "retired" } },
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(tx, context, "hierarchy.level.retire", updated.id, input.reason);
        return updated;
      });
    },

    async tree(parentId?: string) {
      if (parentId) {
        const [parent] = await db
          .select({ id: salesEmployees.id })
          .from(salesEmployees)
          .where(eq(salesEmployees.id, parentId))
          .limit(1);
        if (!parent) {
          throw new ApplicationError(404, "NOT_FOUND", "Parent employee not found", undefined, {
            reason: "HIERARCHY_TREE_PARENT_NOT_FOUND",
          });
        }
      }

      const rows = (await db.execute(sql`
        WITH RECURSIVE
        roots AS (
          SELECT e.id
          FROM sales.employees e
          WHERE e.status = 'active'
            AND ${parentId ? sql`e.manager_id = ${parentId}` : sql`e.manager_id IS NULL`}
        ),
        sub AS (
          SELECT r.id AS root_id, c.id AS node_id, 1 AS depth
          FROM roots r
          JOIN sales.employees c ON c.manager_id = r.id AND c.status = 'active'
          UNION ALL
          SELECT s.root_id, c.id AS node_id, s.depth + 1
          FROM sub s
          JOIN sales.employees c ON c.manager_id = s.node_id AND c.status = 'active'
        ),
        counts AS (
          SELECT
            root_id,
            COUNT(*) FILTER (WHERE depth = 1)::int AS direct_count,
            COUNT(*)::int AS total_count
          FROM sub
          GROUP BY root_id
        )
        SELECT
          e.id,
          e.employee_code AS "employeeCode",
          e.full_name AS "fullName",
          e.mobile,
          e.level_id AS "levelId",
          l.label AS "levelLabel",
          l.rank AS "levelRank",
          e.manager_id AS "managerId",
          e.zone,
          e.state,
          e.status,
          COALESCE(c.direct_count, 0)::int AS "directReportCount",
          COALESCE(c.total_count, 0)::int AS "totalSubtreeCount"
        FROM roots r
        JOIN sales.employees e ON e.id = r.id
        JOIN sales.levels l ON l.id = e.level_id
        LEFT JOIN counts c ON c.root_id = r.id
        ORDER BY l.rank ASC, e.full_name ASC
      `)) as unknown as Array<{
        id: string;
        employeeCode: string;
        fullName: string;
        mobile: string;
        levelId: string;
        levelLabel: string;
        levelRank: number;
        managerId: string | null;
        zone: string | null;
        state: string | null;
        status: "active" | "inactive";
        directReportCount: number;
        totalSubtreeCount: number;
      }>;

      return rows.map(({ mobile, ...rest }) => ({
        ...rest,
        mobileMasked: maskMobile(mobile),
      }));
    },

    async pathToTop(employeeId: string) {
      const [exists] = await db
        .select({ id: salesEmployees.id })
        .from(salesEmployees)
        .where(eq(salesEmployees.id, employeeId))
        .limit(1);
      if (!exists) {
        throw new ApplicationError(404, "NOT_FOUND", "Employee not found", undefined, {
          reason: "HIERARCHY_PATH_EMPLOYEE_NOT_FOUND",
        });
      }

      const rows = (await db.execute(sql`
        WITH RECURSIVE chain AS (
          SELECT
            e.id,
            e.employee_code AS "employeeCode",
            e.full_name AS "fullName",
            e.mobile,
            e.level_id AS "levelId",
            e.manager_id AS "managerId",
            e.status,
            0 AS dist
          FROM sales.employees e
          WHERE e.id = ${employeeId}
          UNION ALL
          SELECT
            m.id,
            m.employee_code AS "employeeCode",
            m.full_name AS "fullName",
            m.mobile,
            m.level_id AS "levelId",
            m.manager_id AS "managerId",
            m.status,
            c.dist + 1
          FROM chain c
          JOIN sales.employees m ON m.id = c."managerId"
          WHERE c.dist < 100
        )
        SELECT
          ch.id,
          ch."employeeCode",
          ch."fullName",
          ch.mobile,
          ch."levelId",
          l.label AS "levelLabel",
          l.rank AS "levelRank",
          ch."managerId",
          ch.status
        FROM chain ch
        JOIN sales.levels l ON l.id = ch."levelId"
        ORDER BY ch.dist DESC
      `)) as unknown as Array<{
        id: string;
        employeeCode: string;
        fullName: string;
        mobile: string;
        levelId: string;
        levelLabel: string;
        levelRank: number;
        managerId: string | null;
        status: "active" | "inactive";
      }>;

      return rows.map(({ mobile, ...rest }) => ({
        ...rest,
        mobileMasked: maskMobile(mobile),
      }));
    },

    async listTailMappings(employeeId: string, includeRemoved = false) {
      const [emp] = await db
        .select({ id: salesEmployees.id })
        .from(salesEmployees)
        .where(eq(salesEmployees.id, employeeId))
        .limit(1);
      if (!emp) {
        throw new ApplicationError(404, "NOT_FOUND", "Employee not found", undefined, {
          reason: "HIERARCHY_TAIL_EMPLOYEE_NOT_FOUND",
        });
      }

      const statusFilter = includeRemoved ? undefined : eq(salesTailMappings.status, "active");

      const [viewerRows, targetRows] = await Promise.all([
        db
          .select({
            id: salesTailMappings.id,
            viewerEmployeeId: salesTailMappings.viewerEmployeeId,
            targetEmployeeId: salesTailMappings.targetEmployeeId,
            status: salesTailMappings.status,
            reason: salesTailMappings.reason,
            createdAt: salesTailMappings.createdAt,
            removedAt: salesTailMappings.removedAt,
            peerCode: salesEmployees.employeeCode,
            peerName: salesEmployees.fullName,
            peerMobile: salesEmployees.mobile,
            peerStatus: salesEmployees.status,
          })
          .from(salesTailMappings)
          .innerJoin(salesEmployees, eq(salesEmployees.id, salesTailMappings.targetEmployeeId))
          .where(
            statusFilter
              ? and(eq(salesTailMappings.viewerEmployeeId, employeeId), statusFilter)
              : eq(salesTailMappings.viewerEmployeeId, employeeId),
          )
          .orderBy(asc(salesEmployees.fullName)),
        db
          .select({
            id: salesTailMappings.id,
            viewerEmployeeId: salesTailMappings.viewerEmployeeId,
            targetEmployeeId: salesTailMappings.targetEmployeeId,
            status: salesTailMappings.status,
            reason: salesTailMappings.reason,
            createdAt: salesTailMappings.createdAt,
            removedAt: salesTailMappings.removedAt,
            peerCode: salesEmployees.employeeCode,
            peerName: salesEmployees.fullName,
            peerMobile: salesEmployees.mobile,
            peerStatus: salesEmployees.status,
          })
          .from(salesTailMappings)
          .innerJoin(salesEmployees, eq(salesEmployees.id, salesTailMappings.viewerEmployeeId))
          .where(
            statusFilter
              ? and(eq(salesTailMappings.targetEmployeeId, employeeId), statusFilter)
              : eq(salesTailMappings.targetEmployeeId, employeeId),
          )
          .orderBy(asc(salesEmployees.fullName)),
      ]);

      const format = (rows: typeof viewerRows) =>
        rows.map(({ peerMobile, createdAt, removedAt, ...rest }) => ({
          ...rest,
          peerMobileMasked: maskMobile(peerMobile),
          createdAt: createdAt.toISOString(),
          removedAt: removedAt?.toISOString() ?? null,
        }));

      return {
        asViewer: format(viewerRows),
        asTarget: format(targetRows),
      };
    },

    async addTailMapping(
      context: AuditContext,
      input: { viewerEmployeeId: string; targetEmployeeId: string; reason: string },
    ) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);

        if (input.viewerEmployeeId === input.targetEmployeeId) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "An employee cannot be tail-mapped to themselves",
            ["targetEmployeeId"],
            {
              reason: "HIERARCHY_TAIL_SELF_FORBIDDEN",
              fieldErrors: { targetEmployeeId: "FIELD_TAIL_SELF_FORBIDDEN" },
            },
          );
        }

        const emps = await tx
          .select({
            id: salesEmployees.id,
            status: salesEmployees.status,
          })
          .from(salesEmployees)
          .where(inArray(salesEmployees.id, [input.viewerEmployeeId, input.targetEmployeeId]));

        const viewer = emps.find((e) => e.id === input.viewerEmployeeId);
        const target = emps.find((e) => e.id === input.targetEmployeeId);
        if (!viewer || viewer.status !== "active") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Viewer employee must exist and be active",
            ["viewerEmployeeId"],
            {
              reason: "HIERARCHY_TAIL_VIEWER_INVALID",
              fieldErrors: { viewerEmployeeId: "FIELD_EMPLOYEE_INVALID" },
            },
          );
        }
        if (!target || target.status !== "active") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Target employee must exist and be active",
            ["targetEmployeeId"],
            {
              reason: "HIERARCHY_TAIL_TARGET_INVALID",
              fieldErrors: { targetEmployeeId: "FIELD_EMPLOYEE_INVALID" },
            },
          );
        }

        const [existing] = await tx
          .select({ id: salesTailMappings.id })
          .from(salesTailMappings)
          .where(
            and(
              eq(salesTailMappings.viewerEmployeeId, input.viewerEmployeeId),
              eq(salesTailMappings.targetEmployeeId, input.targetEmployeeId),
              eq(salesTailMappings.status, "active"),
            ),
          )
          .limit(1);
        if (existing) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "This tail mapping already exists",
            ["targetEmployeeId"],
            {
              reason: "HIERARCHY_TAIL_DUPLICATE",
              fieldErrors: { targetEmployeeId: "FIELD_TAIL_DUPLICATE" },
            },
          );
        }

        // Check if target is already in viewer's subtree.
        const inSubtree = (await tx.execute(sql`
          WITH RECURSIVE sub AS (
            SELECT id FROM sales.employees WHERE manager_id = ${input.viewerEmployeeId}
            UNION ALL
            SELECT e.id FROM sales.employees e JOIN sub s ON e.manager_id = s.id
          )
          SELECT 1 AS found FROM sub WHERE id = ${input.targetEmployeeId} LIMIT 1
        `)) as unknown as Array<{ found: number }>;

        if (inSubtree.length > 0) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Target employee is already in the viewer's subtree",
            ["targetEmployeeId"],
            {
              reason: "HIERARCHY_TAIL_TARGET_IN_SUBTREE",
              fieldErrors: { targetEmployeeId: "FIELD_TAIL_ALREADY_IN_SUBTREE" },
            },
          );
        }

        const [inserted] = await tx
          .insert(salesTailMappings)
          .values({
            viewerEmployeeId: input.viewerEmployeeId,
            targetEmployeeId: input.targetEmployeeId,
            status: "active",
            createdBy: context.actor?.id ?? null,
            reason: input.reason,
          })
          .returning();

        await tx.insert(salesEmployeeHistory).values({
          employeeId: input.viewerEmployeeId,
          kind: "tail_mapping_add",
          changes: {
            tailMappingId: inserted!.id,
            targetEmployeeId: input.targetEmployeeId,
          },
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(
          tx,
          context,
          "hierarchy.tail_mapping.add",
          inserted!.id,
          input.reason,
          undefined,
          {
            viewerEmployeeId: input.viewerEmployeeId,
            targetEmployeeId: input.targetEmployeeId,
          },
        );

        return inserted!;
      });
    },

    async removeTailMapping(context: AuditContext, id: string, input: { reason: string }) {
      return db.transaction(async (tx) => {
        await acquireHierarchyLock(tx);
        const [current] = await tx
          .select()
          .from(salesTailMappings)
          .where(eq(salesTailMappings.id, id))
          .limit(1);
        if (!current) {
          throw new ApplicationError(404, "NOT_FOUND", "Tail mapping not found", undefined, {
            reason: "HIERARCHY_TAIL_REMOVE_NOT_FOUND",
          });
        }
        if (current.status !== "active") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Tail mapping is already removed",
            ["status"],
            {
              reason: "HIERARCHY_TAIL_ALREADY_REMOVED",
              fieldErrors: { status: "FIELD_TAIL_ALREADY_REMOVED" },
            },
          );
        }

        const now = new Date();
        const [updated] = await tx
          .update(salesTailMappings)
          .set({
            status: "removed",
            removedBy: context.actor?.id ?? null,
            removedAt: now,
            reason: input.reason,
          })
          .where(eq(salesTailMappings.id, id))
          .returning();

        await tx.insert(salesEmployeeHistory).values({
          employeeId: current.viewerEmployeeId,
          kind: "tail_mapping_remove",
          changes: {
            tailMappingId: id,
            targetEmployeeId: current.targetEmployeeId,
          },
          actorId: context.actor?.id ?? null,
          reason: input.reason,
          requestId: context.requestId,
        });

        await appendAudit(
          tx,
          context,
          "hierarchy.tail_mapping.remove",
          id,
          input.reason,
          undefined,
          {
            viewerEmployeeId: current.viewerEmployeeId,
            targetEmployeeId: current.targetEmployeeId,
          },
        );

        return updated!;
      });
    },
  };
}
