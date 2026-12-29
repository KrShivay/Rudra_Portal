import { randomUUID } from "node:crypto";
import { and, desc, eq, like, ne, sql } from "drizzle-orm";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import {
  backofficeResponsibilities,
  backofficeResponsibilityPermissions,
  backofficeRoleResponsibilities,
  backofficeRoles,
  salesDevices,
  salesEmployees,
  salesLevels,
  salesRefreshTokens,
  salesSessions,
} from "../../platform/db-schema.js";
import { saveSessionGeo } from "../../platform/session-geo.js";
import { ApplicationError } from "../../platform/errors.js";

type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];

export interface SalesEmployeeProfile {
  employeeId: string;
  employeeCode: string;
  name: string;
  levelLabel: string;
  permissions: string[];
  mobile: string;
  generation: number;
}

export type SalesSurface = "sales" | "field";

export type LiveSessionCheck =
  { status: "ok"; profile: SalesEmployeeProfile } | { status: "error"; error: ApplicationError };

export type SalesRotateResult =
  | {
      status: "ok";
      sessionId: string;
      employeeId: string;
      deviceId: string;
      familyId: string;
      generation: number;
      employeeCode: string;
    }
  | { status: "replaced" }
  | { status: "reuse"; employeeId: string; deviceId: string; familyId: string }
  | { status: "stale" };

export type SalesRepository = ReturnType<typeof createSalesRepository>;

/** What a sales role may do now; a role or responsibility that is switched off gives nothing. */
export async function loadPermissions(tx: Tx | Database["db"], roleId: string): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ permission: backofficeResponsibilityPermissions.permission })
    .from(backofficeRoles)
    .innerJoin(
      backofficeRoleResponsibilities,
      eq(backofficeRoleResponsibilities.roleId, backofficeRoles.id),
    )
    .innerJoin(
      backofficeResponsibilities,
      eq(backofficeResponsibilities.id, backofficeRoleResponsibilities.responsibilityId),
    )
    .innerJoin(
      backofficeResponsibilityPermissions,
      eq(backofficeResponsibilityPermissions.responsibilityId, backofficeResponsibilities.id),
    )
    .where(
      and(
        eq(backofficeRoles.id, roleId),
        eq(backofficeRoles.portal, "sales"),
        eq(backofficeRoles.status, "active"),
        eq(backofficeResponsibilities.status, "active"),
        like(backofficeResponsibilityPermissions.permission, "sales.%"),
      ),
    );
  return rows
    .map((row) => row.permission)
    .filter((permission) => permission.startsWith("sales."))
    .sort();
}

export function createSalesRepository(
  db: Database["db"],
  config: Config,
  clock = () => new Date(),
) {
  async function loadProfileFromRow(
    tx: Tx | Database["db"],
    row: {
      id: string;
      employeeCode: string;
      fullName: string;
      mobile: string;
      roleId: string;
      generation: number;
      levelLabel: string;
    },
  ): Promise<SalesEmployeeProfile> {
    const permissions = await loadPermissions(tx, row.roleId);
    return {
      employeeId: row.id,
      employeeCode: row.employeeCode,
      name: row.fullName,
      levelLabel: row.levelLabel,
      permissions,
      mobile: row.mobile,
      generation: row.generation,
    };
  }

  async function lockEmployee(tx: Tx, employeeId: string) {
    const [employee] = await tx
      .select()
      .from(salesEmployees)
      .where(eq(salesEmployees.id, employeeId))
      .for("update");
    return employee;
  }

  async function revokeOtherSessions(tx: Tx, employeeId: string, now: Date) {
    await tx
      .update(salesSessions)
      .set({ status: "replaced", endedReason: "single_session", endedAt: now })
      .where(and(eq(salesSessions.employeeId, employeeId), eq(salesSessions.status, "active")));
    await tx
      .update(salesRefreshTokens)
      .set({ status: "revoked", revokedReason: "single_session", revokedAt: now })
      .where(
        and(
          eq(salesRefreshTokens.employeeId, employeeId),
          ne(salesRefreshTokens.status, "revoked"),
        ),
      );
  }

  function refreshExpiry(now: Date, familyStart: Date) {
    return new Date(
      Math.min(
        now.getTime() + config.SESSION_IDLE_SECONDS * 1000,
        familyStart.getTime() + config.SESSION_ABSOLUTE_SECONDS * 1000,
      ),
    );
  }

  return {
    async findEmployeeByMobile(mobile: string) {
      const [row] = await db
        .select({
          id: salesEmployees.id,
          employeeCode: salesEmployees.employeeCode,
          fullName: salesEmployees.fullName,
          mobile: salesEmployees.mobile,
          status: salesEmployees.status,
          generation: salesEmployees.generation,
        })
        .from(salesEmployees)
        .where(eq(salesEmployees.mobile, mobile))
        .orderBy(desc(sql`CASE WHEN ${salesEmployees.status} = 'active' THEN 1 ELSE 0 END`))
        .limit(1);
      return row ?? null;
    },

    async device(deviceId: string) {
      const [row] = await db.select().from(salesDevices).where(eq(salesDevices.id, deviceId));
      return row ?? null;
    },

    async createWebSession(input: {
      employeeId: string;
      generation: number;
      expiresAt: Date;
    }): Promise<{ sessionId: string; profile: SalesEmployeeProfile } | null> {
      const now = clock();
      return db.transaction(async (tx) => {
        const employee = await lockEmployee(tx, input.employeeId);
        if (!employee || employee.status !== "active" || employee.generation !== input.generation) {
          return null;
        }
        const [level] = await tx
          .select({ label: salesLevels.label })
          .from(salesLevels)
          .where(eq(salesLevels.id, employee.levelId));
        if (!level) return null;

        await revokeOtherSessions(tx, employee.id, now);
        const [session] = await tx
          .insert(salesSessions)
          .values({
            employeeId: employee.id,
            surface: "sales",
            deviceId: null,
            generation: employee.generation,
            status: "active",
            createdAt: now,
            lastSeenAt: now,
            expiresAt: input.expiresAt,
          })
          .returning({ id: salesSessions.id });
        if (!session) return null;

        await tx
          .update(salesEmployees)
          .set({ lastSignInAt: now })
          .where(eq(salesEmployees.id, employee.id));
        await saveSessionGeo(tx, `sales:${session.id}`, employee.id);

        const profile = await loadProfileFromRow(tx, {
          ...employee,
          levelLabel: level.label,
        });
        return { sessionId: session.id, profile };
      });
    },

    async bindFieldDeviceAndCreateSession(input: {
      employeeId: string;
      generation: number;
      installId: string;
      model: string;
      appVersion: string;
      publicKey: string;
      tokenHash: string;
    }): Promise<{
      sessionId: string;
      deviceId: string;
      familyId: string;
      employeeCode: string;
      generation: number;
    } | null> {
      const now = clock();
      const sessionExpiresAt = new Date(now.getTime() + config.SESSION_ABSOLUTE_SECONDS * 1000);
      return db.transaction(async (tx) => {
        const employee = await lockEmployee(tx, input.employeeId);
        if (!employee || employee.status !== "active" || employee.generation !== input.generation) {
          return null;
        }

        // Phone change / re-bind: revoke old active device (row kept, status revoked).
        await tx
          .update(salesDevices)
          .set({ status: "revoked", revokedReason: "replaced", revokedAt: now })
          .where(and(eq(salesDevices.employeeId, employee.id), eq(salesDevices.status, "active")));
        await tx
          .update(salesRefreshTokens)
          .set({ status: "revoked", revokedReason: "replaced", revokedAt: now })
          .where(
            and(
              eq(salesRefreshTokens.employeeId, employee.id),
              ne(salesRefreshTokens.status, "revoked"),
            ),
          );

        const [device] = await tx
          .insert(salesDevices)
          .values({
            employeeId: employee.id,
            installId: input.installId,
            model: input.model,
            appVersion: input.appVersion,
            publicKey: input.publicKey,
            status: "active",
            lastSeenAt: now,
            boundAt: now,
          })
          .returning({ id: salesDevices.id });
        if (!device) return null;

        await revokeOtherSessions(tx, employee.id, now);
        const [session] = await tx
          .insert(salesSessions)
          .values({
            employeeId: employee.id,
            surface: "field",
            deviceId: device.id,
            generation: employee.generation,
            status: "active",
            createdAt: now,
            lastSeenAt: now,
            expiresAt: sessionExpiresAt,
          })
          .returning({ id: salesSessions.id });
        if (!session) return null;

        const familyId = randomUUID();
        await tx.insert(salesRefreshTokens).values({
          employeeId: employee.id,
          deviceId: device.id,
          familyId,
          tokenHash: input.tokenHash,
          generation: employee.generation,
          status: "active",
          createdAt: now,
          expiresAt: refreshExpiry(now, now),
        });

        await tx
          .update(salesEmployees)
          .set({ lastSignInAt: now })
          .where(eq(salesEmployees.id, employee.id));
        await saveSessionGeo(tx, `field:${session.id}`, employee.id);

        return {
          sessionId: session.id,
          deviceId: device.id,
          familyId,
          employeeCode: employee.employeeCode,
          generation: employee.generation,
        };
      });
    },

    async validateLiveSession(input: {
      sessionId: string;
      employeeId: string;
      generation: number;
      surface: SalesSurface;
      deviceId?: string;
    }): Promise<LiveSessionCheck> {
      const now = clock();
      const [row] = await db
        .select({
          sessionStatus: salesSessions.status,
          sessionExpiresAt: salesSessions.expiresAt,
          sessionLastSeenAt: salesSessions.lastSeenAt,
          sessionDeviceId: salesSessions.deviceId,
          sessionSurface: salesSessions.surface,
          employeeId: salesEmployees.id,
          employeeCode: salesEmployees.employeeCode,
          fullName: salesEmployees.fullName,
          mobile: salesEmployees.mobile,
          roleId: salesEmployees.roleId,
          employeeStatus: salesEmployees.status,
          employeeGeneration: salesEmployees.generation,
          levelLabel: salesLevels.label,
        })
        .from(salesSessions)
        .innerJoin(salesEmployees, eq(salesEmployees.id, salesSessions.employeeId))
        .innerJoin(salesLevels, eq(salesLevels.id, salesEmployees.levelId))
        .where(
          and(
            eq(salesSessions.id, input.sessionId),
            eq(salesSessions.employeeId, input.employeeId),
          ),
        );

      if (!row || row.sessionSurface !== input.surface) {
        return {
          status: "error",
          error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
            reason: "SALES_SESSION_MISSING",
          }),
        };
      }
      if (row.sessionStatus === "replaced") {
        return {
          status: "error",
          error: new ApplicationError(
            401,
            "SESSION_REPLACED",
            "You were signed out because your account signed in on another device.",
            { reason: "SALES_SESSION_REPLACED" },
          ),
        };
      }
      if (row.sessionStatus !== "active") {
        return {
          status: "error",
          error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
            reason: "SALES_SESSION_ENDED",
          }),
        };
      }
      if (row.sessionExpiresAt.getTime() <= now.getTime()) {
        await db
          .update(salesSessions)
          .set({ status: "ended", endedReason: "expired", endedAt: now })
          .where(and(eq(salesSessions.id, input.sessionId), eq(salesSessions.status, "active")));
        return {
          status: "error",
          error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
            reason: "SALES_SESSION_EXPIRED",
          }),
        };
      }
      if (row.employeeStatus !== "active") {
        await db
          .update(salesSessions)
          .set({ status: "ended", endedReason: "inactive", endedAt: now })
          .where(and(eq(salesSessions.id, input.sessionId), eq(salesSessions.status, "active")));
        return {
          status: "error",
          error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
            reason: "SALES_EMPLOYEE_INACTIVE",
          }),
        };
      }
      if (row.employeeGeneration !== input.generation) {
        await db
          .update(salesSessions)
          .set({ status: "ended", endedReason: "generation_changed", endedAt: now })
          .where(and(eq(salesSessions.id, input.sessionId), eq(salesSessions.status, "active")));
        return {
          status: "error",
          error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
            reason: "SALES_GENERATION_CHANGED",
          }),
        };
      }
      if (input.surface === "field") {
        if (!input.deviceId || row.sessionDeviceId !== input.deviceId) {
          return {
            status: "error",
            error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
              reason: "SALES_DEVICE_MISMATCH",
            }),
          };
        }
        const [device] = await db
          .select({ status: salesDevices.status, lastSeenAt: salesDevices.lastSeenAt })
          .from(salesDevices)
          .where(
            and(eq(salesDevices.id, input.deviceId), eq(salesDevices.employeeId, row.employeeId)),
          );
        if (!device || device.status !== "active") {
          await db
            .update(salesSessions)
            .set({ status: "ended", endedReason: "device_revoked", endedAt: now })
            .where(and(eq(salesSessions.id, input.sessionId), eq(salesSessions.status, "active")));
          return {
            status: "error",
            error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
              reason: "SALES_DEVICE_REVOKED",
            }),
          };
        }
        if (now.getTime() - device.lastSeenAt.getTime() > 60_000) {
          await db
            .update(salesDevices)
            .set({ lastSeenAt: now })
            .where(eq(salesDevices.id, input.deviceId));
        }
      }

      if (now.getTime() - row.sessionLastSeenAt.getTime() > 60_000) {
        await db
          .update(salesSessions)
          .set({ lastSeenAt: now })
          .where(eq(salesSessions.id, input.sessionId));
      }

      const profile = await loadProfileFromRow(db, {
        id: row.employeeId,
        employeeCode: row.employeeCode,
        fullName: row.fullName,
        mobile: row.mobile,
        roleId: row.roleId,
        generation: row.employeeGeneration,
        levelLabel: row.levelLabel,
      });
      return { status: "ok", profile };
    },

    async endSession(sessionId: string, employeeId: string, reason: string, familyId?: string) {
      const now = clock();
      await db.transaction(async (tx) => {
        await tx
          .update(salesSessions)
          .set({ status: "ended", endedReason: reason, endedAt: now })
          .where(
            and(
              eq(salesSessions.id, sessionId),
              eq(salesSessions.employeeId, employeeId),
              eq(salesSessions.status, "active"),
            ),
          );
        if (familyId) {
          await tx
            .update(salesRefreshTokens)
            .set({ status: "revoked", revokedReason: reason, revokedAt: now })
            .where(
              and(
                eq(salesRefreshTokens.familyId, familyId),
                ne(salesRefreshTokens.status, "revoked"),
              ),
            );
        }
      });
    },

    async findRefresh(tokenHash: string) {
      const [row] = await db
        .select()
        .from(salesRefreshTokens)
        .where(eq(salesRefreshTokens.tokenHash, tokenHash));
      return row ?? null;
    },

    async rotateRefresh(tokenHash: string, nextTokenHash: string): Promise<SalesRotateResult> {
      const now = clock();
      return db.transaction(async (tx) => {
        const [initial] = await tx
          .select({ employeeId: salesRefreshTokens.employeeId })
          .from(salesRefreshTokens)
          .where(eq(salesRefreshTokens.tokenHash, tokenHash));
        if (!initial) return { status: "stale" };

        // Lock employee first (matching web sign-in and device bind) to prevent deadlocks.
        const employee = await lockEmployee(tx, initial.employeeId);
        const [prior] = await tx
          .select()
          .from(salesRefreshTokens)
          .where(eq(salesRefreshTokens.tokenHash, tokenHash))
          .for("update");
        if (!prior) return { status: "stale" };

        if (!employee || employee.status !== "active" || employee.generation !== prior.generation) {
          await tx
            .update(salesRefreshTokens)
            .set({ status: "revoked", revokedReason: "stale", revokedAt: now })
            .where(
              and(
                eq(salesRefreshTokens.familyId, prior.familyId),
                ne(salesRefreshTokens.status, "revoked"),
              ),
            );
          return { status: "stale" };
        }

        if (prior.status === "rotated") {
          await tx
            .update(salesRefreshTokens)
            .set({ status: "revoked", revokedReason: "reuse", revokedAt: now })
            .where(
              and(
                eq(salesRefreshTokens.familyId, prior.familyId),
                ne(salesRefreshTokens.status, "revoked"),
              ),
            );
          await tx
            .update(salesSessions)
            .set({ status: "ended", endedReason: "reuse", endedAt: now })
            .where(
              and(
                eq(salesSessions.employeeId, prior.employeeId),
                eq(salesSessions.deviceId, prior.deviceId),
                eq(salesSessions.status, "active"),
              ),
            );
          return {
            status: "reuse",
            employeeId: prior.employeeId,
            deviceId: prior.deviceId,
            familyId: prior.familyId,
          };
        }

        if (
          prior.status === "revoked" &&
          (prior.revokedReason === "single_session" || prior.revokedReason === "replaced")
        ) {
          return { status: "replaced" };
        }

        if (prior.status !== "active" || prior.expiresAt.getTime() <= now.getTime()) {
          return { status: "stale" };
        }

        const [device] = await tx
          .select()
          .from(salesDevices)
          .where(eq(salesDevices.id, prior.deviceId));
        if (!device || device.status !== "active") {
          if (device?.revokedReason === "single_session" || device?.revokedReason === "replaced") {
            return { status: "replaced" };
          }
          return { status: "stale" };
        }

        const [session] = await tx
          .select()
          .from(salesSessions)
          .where(
            and(
              eq(salesSessions.employeeId, prior.employeeId),
              eq(salesSessions.deviceId, prior.deviceId),
              eq(salesSessions.surface, "field"),
            ),
          )
          .orderBy(desc(salesSessions.createdAt))
          .limit(1)
          .for("update");
        if (!session) return { status: "stale" };
        if (session.status === "replaced") return { status: "replaced" };
        if (session.status !== "active" || session.expiresAt.getTime() <= now.getTime()) {
          return { status: "stale" };
        }

        await tx
          .update(salesRefreshTokens)
          .set({ status: "rotated" })
          .where(eq(salesRefreshTokens.id, prior.id));

        await tx.insert(salesRefreshTokens).values({
          employeeId: prior.employeeId,
          deviceId: prior.deviceId,
          familyId: prior.familyId,
          tokenHash: nextTokenHash,
          generation: employee.generation,
          status: "active",
          createdAt: now,
          expiresAt: refreshExpiry(now, session.createdAt),
        });

        await tx
          .update(salesSessions)
          .set({ lastSeenAt: now })
          .where(eq(salesSessions.id, session.id));
        await tx
          .update(salesDevices)
          .set({ lastSeenAt: now })
          .where(eq(salesDevices.id, prior.deviceId));
        await saveSessionGeo(tx, `field:${session.id}`, employee.id);

        return {
          status: "ok",
          sessionId: session.id,
          employeeId: employee.id,
          deviceId: prior.deviceId,
          familyId: prior.familyId,
          generation: employee.generation,
          employeeCode: employee.employeeCode,
        };
      });
    },
  };
}
