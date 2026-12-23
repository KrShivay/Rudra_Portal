import { and, eq, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { backofficeUsers } from "../../platform/db-schema.js";
import {
  backofficeResponsibilities,
  backofficeResponsibilityPermissions,
  backofficeRoleResponsibilities,
  backofficeRoles,
  backofficeUserRoles,
} from "../roles/schema.js";
import { dummyPasswordHash, hashPassword, verifyPassword } from "@rd/server-kit/password";
import { passwordProblem } from "@rd/server-kit/password-policy";
import {
  mergePermissionGrants,
  permissionsForRole,
  type EffectivePermission,
} from "@rd/server-kit/permissions";
import { hasKycAccess } from "../../platform/schemas.js";
import type { Session } from "../../platform/session.js";

const GRANT_TO_PERMISSION: Record<string, string> = {
  kyc_crm_agent: "kyc.crm.read",
  kyc_profile_edit: "kyc.profile.edit",
  kyc_document_verification: "kyc.documents.verify",
};

async function loadEffectivePermissions(
  db: Pick<Database["db"], "select">,
  userId: string,
  fallbackRole: string,
  grants?: readonly string[],
): Promise<EffectivePermission[]> {
  const grantEntries: EffectivePermission[] = (grants ?? [])
    .map((g) => GRANT_TO_PERMISSION[g])
    .filter((p): p is string => Boolean(p))
    .map((permission) => ({ permission, scopes: null }));
  try {
    const existingAssignments = await db
      .select({ roleId: backofficeUserRoles.roleId })
      .from(backofficeUserRoles)
      .where(eq(backofficeUserRoles.userId, userId))
      .limit(1);

    if (existingAssignments.length === 0) {
      return mergePermissionGrants([...permissionsForRole(fallbackRole), ...grantEntries]);
    }

    const rows = await db
      .select({
        permission: backofficeResponsibilityPermissions.permission,
        scope: backofficeResponsibilityPermissions.scope,
      })
      .from(backofficeUserRoles)
      .innerJoin(
        backofficeRoles,
        and(
          eq(backofficeUserRoles.roleId, backofficeRoles.id),
          eq(backofficeRoles.status, "active"),
        ),
      )
      .innerJoin(
        backofficeRoleResponsibilities,
        eq(backofficeRoles.id, backofficeRoleResponsibilities.roleId),
      )
      .innerJoin(
        backofficeResponsibilities,
        and(
          eq(backofficeRoleResponsibilities.responsibilityId, backofficeResponsibilities.id),
          eq(backofficeResponsibilities.status, "active"),
        ),
      )
      .innerJoin(
        backofficeResponsibilityPermissions,
        eq(backofficeResponsibilities.id, backofficeResponsibilityPermissions.responsibilityId),
      )
      .where(
        and(eq(backofficeUserRoles.userId, userId), eq(backofficeUserRoles.status, "active")),
      );

    return mergePermissionGrants([
      ...rows.map((r) => ({ permission: r.permission, scopes: r.scope ?? null })),
      ...grantEntries,
    ]);
  } catch (error: unknown) {
    const err = error as { code?: string; cause?: { code?: string } } | null;
    const code = err?.code ?? err?.cause?.code;
    if (code === "42P01") {
      return mergePermissionGrants([...permissionsForRole(fallbackRole), ...grantEntries]);
    }
    throw error;
  }
}

export function createAuthRepository(db: Database["db"]) {
  return {
    async findUser(id: string) {
      const [user] = await db
        .select({
          id: backofficeUsers.id,
          email: backofficeUsers.email,
          name: backofficeUsers.name,
          role: backofficeUsers.role,
          grants: backofficeUsers.grants,
          mustChange: backofficeUsers.mustChange,
          generation: backofficeUsers.generation,
          disabledAt: backofficeUsers.disabledAt,
        })
        .from(backofficeUsers)
        .where(eq(backofficeUsers.id, id));
      if (!user) return undefined;
      const permissions = await loadEffectivePermissions(db, user.id, user.role, user.grants);
      return { ...user, permissions };
    },
    async authenticate(
      context: AuditContext,
      password: string,
      attempt: { email: string; kycOrigin?: boolean } | { session: Session; newPassword: string },
    ) {
      const result = await db.transaction(async (tx) => {
        const login = "email" in attempt;
        const [user] = await tx
          .select()
          .from(backofficeUsers)
          .where(
            login
              ? eq(sql`lower(${backofficeUsers.email})`, attempt.email)
              : eq(backofficeUsers.id, attempt.session.userId),
          )
          .for("update");
        const verified = await verifyPassword(
          user?.passwordHash ?? (await dummyPasswordHash),
          password,
        );
        const actor = { ...context, actor: user };
        const action = login ? "auth.login" : "auth.password_change";
        const now = new Date();

        if (!login && (!user || user.disabledAt || user.generation !== attempt.session.generation))
          return { reason: "UNAUTHENTICATED" } as const;

        if (!user || user.disabledAt) {
          await appendAudit(tx, actor, action, user?.id, "INVALID_CREDENTIALS");
          return { reason: "INVALID_CREDENTIALS" } as const;
        }

        if (user.lockedUntil && user.lockedUntil > now) {
          await appendAudit(tx, actor, action, user.id, "ACCOUNT_LOCKED");
          return { reason: "ACCOUNT_LOCKED" } as const;
        }

        if (!verified) {
          const failedCount = (user.lockedUntil ? 0 : user.failedCount) + 1;
          const lockedUntil = failedCount >= 5 ? new Date(now.getTime() + 3_600_000) : null;
          await tx
            .update(backofficeUsers)
            .set({ failedCount, lockedUntil, updatedAt: now })
            .where(eq(backofficeUsers.id, user.id));
          const reason = lockedUntil ? "ACCOUNT_LOCKED" : "INVALID_CREDENTIALS";
          await appendAudit(tx, actor, action, user.id, reason);
          return { reason } as const;
        }

        if (login && user.mustChange && user.temporaryExpiresAt && user.temporaryExpiresAt <= now) {
          await appendAudit(tx, actor, action, user.id, "temporary_expired");
          return { reason: "TEMPORARY_PASSWORD_EXPIRED" } as const;
        }

        if (!login && passwordProblem(attempt.newPassword, user)) {
          await appendAudit(tx, actor, action, user.id, "WEAK_PASSWORD");
          return { reason: "WEAK_PASSWORD" } as const;
        }

        if (login && attempt.kycOrigin && !hasKycAccess(user)) {
          await appendAudit(tx, actor, action, user.id, "FORBIDDEN");
          return { reason: "FORBIDDEN" } as const;
        }
        const credential = login
          ? {}
          : {
              passwordHash: await hashPassword(attempt.newPassword),
              generation: user.generation + 1,
              mustChange: false,
              temporaryExpiresAt: null,
            };
        await tx
          .update(backofficeUsers)
          .set({ failedCount: 0, lockedUntil: null, updatedAt: now, ...credential })
          .where(eq(backofficeUsers.id, user.id));
        await appendAudit(tx, actor, action, user.id);
        const { id, email, name, role, grants } = user;
        return {
          user: {
            id,
            email,
            name,
            role,
            ...(grants.length && { grants }),
            generation: credential.generation ?? user.generation,
            mustChange: credential.mustChange ?? user.mustChange,
          },
        } as const;
      });
      if ("reason" in result && result.reason) return { reason: result.reason } as const;
      const permissions = await loadEffectivePermissions(
        db,
        result.user.id,
        result.user.role,
        result.user.grants,
      );
      return { user: { ...result.user, permissions } } as const;
    },
    async auditLogout(context: AuditContext, userId: string) {
      await appendAudit(db, context, "auth.logout", userId);
    },
  };
}
