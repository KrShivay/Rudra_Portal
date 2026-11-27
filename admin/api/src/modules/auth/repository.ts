import { eq, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { backofficeUsers } from "../../platform/db-schema.js";
import { dummyPasswordHash, hashPassword, verifyPassword } from "@rd/server-kit/password";
import { passwordProblem } from "@rd/server-kit/password-policy";
import { hasKycAccess } from "../../platform/schemas.js";
import type { Session } from "../../platform/session.js";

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
      return user;
    },
    async authenticate(
      context: AuditContext,
      password: string,
      attempt: { email: string; kycOrigin?: boolean } | { session: Session; newPassword: string },
    ) {
      return db.transaction(async (tx) => {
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
    },
    async auditLogout(context: AuditContext, userId: string) {
      await appendAudit(db, context, "auth.logout", userId);
    },
  };
}
