import { and, eq } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { backofficeRoles, backofficeUserRoles } from "./schema.js";

/**
 * Keep `backoffice_user_roles` in sync when a staff user is created, bootstrapped,
 * or has their legacy `backoffice_users.role` changed.
 */
export async function syncSystemUserRole(
  tx: Pick<Database["db"], "select" | "insert" | "update">,
  {
    userId,
    role,
    previousRole,
    actorId,
  }: {
    userId: string;
    role: string;
    previousRole?: string;
    actorId?: string;
  },
): Promise<void> {
  try {
    const now = new Date();
    if (previousRole && previousRole !== role) {
      const [prevRole] = await tx
        .select({ id: backofficeRoles.id })
        .from(backofficeRoles)
        .where(and(eq(backofficeRoles.name, previousRole), eq(backofficeRoles.isSystem, true)))
        .limit(1);
      if (prevRole) {
        await tx
          .update(backofficeUserRoles)
          .set({ status: "revoked", revokedBy: actorId ?? null, revokedAt: now })
          .where(
            and(
              eq(backofficeUserRoles.userId, userId),
              eq(backofficeUserRoles.roleId, prevRole.id),
              eq(backofficeUserRoles.status, "active"),
            ),
          );
      }
    }

    const [nextRole] = await tx
      .select({ id: backofficeRoles.id })
      .from(backofficeRoles)
      .where(and(eq(backofficeRoles.name, role), eq(backofficeRoles.isSystem, true)))
      .limit(1);
    if (!nextRole) return;

    await tx
      .insert(backofficeUserRoles)
      .values({
        userId,
        roleId: nextRole.id,
        grantedBy: actorId ?? null,
        grantedAt: now,
        status: "active",
      })
      .onConflictDoUpdate({
        target: [backofficeUserRoles.userId, backofficeUserRoles.roleId],
        set: {
          status: "active",
          grantedBy: actorId ?? null,
          grantedAt: now,
          revokedBy: null,
          revokedAt: null,
        },
      });
  } catch (error: unknown) {
    const err = error as { code?: string; cause?: { code?: string } } | null;
    const code = err?.code ?? err?.cause?.code;
    if (code === "42P01") return;
    throw error;
  }
}
