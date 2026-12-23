import { asc, eq } from "drizzle-orm";
import { appendAudit, type AuditContext, type Role } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { backofficeUsers } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { syncSystemUserRole } from "../roles/sync.js";

type Grants = typeof backofficeUsers.$inferSelect.grants;

const userColumns = {
  id: backofficeUsers.id,
  email: backofficeUsers.email,
  name: backofficeUsers.name,
  role: backofficeUsers.role,
  grants: backofficeUsers.grants,
  mustChange: backofficeUsers.mustChange,
  temporaryExpiresAt: backofficeUsers.temporaryExpiresAt,
  disabledAt: backofficeUsers.disabledAt,
};

export function createUserRepository(db: Database["db"]) {
  return {
    list: () => db.select(userColumns).from(backofficeUsers).orderBy(asc(backofficeUsers.email)),
    async create(
      context: AuditContext,
      values: {
        email: string;
        name: string;
        role: Role;
        grants?: Grants;
        passwordHash: string;
        temporaryExpiresAt: Date;
      },
    ) {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .insert(backofficeUsers)
          .values({ ...values, grants: [...new Set(values.grants)] })
          .onConflictDoNothing()
          .returning(userColumns);
        if (!user)
          throw new ApplicationError(409, "EMAIL_EXISTS", "Email already exists", undefined, {
            reason: "STAFF_USER_CREATE_EMAIL_ALREADY_ASSIGNED",
          });
        await syncSystemUserRole(tx, {
          userId: user.id,
          role: user.role,
          actorId: context.actor?.id,
        });
        await appendAudit(tx, context, "user.create", user.id);
        return user;
      });
    },
    async update(
      context: AuditContext,
      id: string,
      values: { name?: string; role?: Role; grants?: Grants; disabled?: boolean },
    ) {
      return db.transaction(async (tx) => {
        const [prior] = await tx
          .select({
            role: backofficeUsers.role,
            grants: backofficeUsers.grants,
            generation: backofficeUsers.generation,
            disabledAt: backofficeUsers.disabledAt,
          })
          .from(backofficeUsers)
          .where(eq(backofficeUsers.id, id))
          .for("update");
        if (!prior)
          throw new ApplicationError(404, "NOT_FOUND", "User not found", undefined, {
            reason: "STAFF_USER_UPDATE_ID_UNKNOWN",
          });
        const roleChanged = values.role !== undefined && values.role !== prior.role;
        const grants = values.grants && [...new Set(values.grants)];
        const grantsChanged =
          grants !== undefined &&
          (grants.length !== prior.grants.length ||
            grants.some((grant) => !prior.grants.includes(grant)));
        if (id === context.actor?.id && (roleChanged || values.disabled))
          throw new ApplicationError(
            403,
            "FORBIDDEN",
            "Cannot disable or demote your own account",
            undefined,
            { reason: "STAFF_USER_SELF_DISABLE_OR_DEMOTION_DENIED" },
          );
        const updatedAt = new Date();
        const [user] = await tx
          .update(backofficeUsers)
          .set({
            name: values.name,
            role: values.role,
            grants,
            disabledAt:
              values.disabled === undefined
                ? undefined
                : values.disabled
                  ? (prior.disabledAt ?? updatedAt)
                  : null,
            generation:
              roleChanged || grantsChanged || (values.disabled && !prior.disabledAt)
                ? prior.generation + 1
                : prior.generation,
            updatedAt,
          })
          .where(eq(backofficeUsers.id, id))
          .returning(userColumns);
        const disabledChanged =
          values.disabled !== undefined && values.disabled !== (prior.disabledAt !== null);
        if (roleChanged && values.role) {
          await syncSystemUserRole(tx, {
            userId: id,
            role: values.role,
            previousRole: prior.role,
            actorId: context.actor?.id,
          });
        }
        await appendAudit(
          tx,
          context,
          "user.update",
          id,
          roleChanged || grantsChanged || disabledChanged ? "privileges_changed" : undefined,
        );
        return user!;
      });
    },
  };
}
