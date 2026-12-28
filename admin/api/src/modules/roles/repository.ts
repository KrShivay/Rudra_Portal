import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  canGrantPermission,
  hasPermission,
  mergePermissionGrants,
  type EffectivePermission,
  type Portal,
} from "@rd/server-kit/permissions";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { backofficeUsers } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import {
  backofficeResponsibilities,
  backofficeResponsibilityPermissions,
  backofficeRoleResponsibilities,
  backofficeRoles,
  backofficeUserRoles,
} from "./schema.js";

export type ResponsibilityPermissionInput = {
  permission: string;
  scopes: string[] | null;
};

export type ResponsibilityDto = {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  status: "active" | "disabled";
  permissions: ResponsibilityPermissionInput[];
  createdAt: string;
  updatedAt: string;
};

export type RoleDto = {
  id: string;
  portal: Portal;
  name: string;
  description: string;
  isSystem: boolean;
  status: "active" | "disabled";
  responsibilities: Array<{ id: string; name: string; status: "active" | "disabled" }>;
  createdAt: string;
  updatedAt: string;
};

function assertCanGrantAll(
  actorPermissions: readonly EffectivePermission[] | undefined,
  grants: readonly ResponsibilityPermissionInput[],
) {
  for (const grant of grants) {
    if (!canGrantPermission(actorPermissions, grant.permission, grant.scopes)) {
      throw new ApplicationError(
        403,
        "FORBIDDEN",
        "Cannot grant a permission or scope you do not hold",
        undefined,
        { reason: "ADMIN_ROLES_PERMISSION_ESCALATION" },
      );
    }
  }
}

export function createRolesRepository(db: Database["db"]) {
  async function loadResponsibilities(
    runner: Pick<Database["db"], "select">,
    ids?: readonly string[],
  ): Promise<ResponsibilityDto[]> {
    const respRows = ids?.length
      ? await runner
          .select()
          .from(backofficeResponsibilities)
          .where(inArray(backofficeResponsibilities.id, [...ids]))
          .orderBy(asc(backofficeResponsibilities.name))
      : await runner
          .select()
          .from(backofficeResponsibilities)
          .orderBy(asc(backofficeResponsibilities.name));

    if (!respRows.length) return [];
    const permRows = await runner
      .select()
      .from(backofficeResponsibilityPermissions)
      .where(
        inArray(
          backofficeResponsibilityPermissions.responsibilityId,
          respRows.map((r) => r.id),
        ),
      )
      .orderBy(asc(backofficeResponsibilityPermissions.permission));

    const permMap = new Map<string, ResponsibilityPermissionInput[]>();
    for (const p of permRows) {
      const list = permMap.get(p.responsibilityId) ?? [];
      list.push({ permission: p.permission, scopes: p.scope ?? null });
      permMap.set(p.responsibilityId, list);
    }

    return respRows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      status: r.status,
      permissions: permMap.get(r.id) ?? [],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async function loadRoles(
    runner: Pick<Database["db"], "select">,
    filter?: { portal?: Portal; ids?: readonly string[] },
  ): Promise<RoleDto[]> {
    const conditions = [];
    if (filter?.portal) conditions.push(eq(backofficeRoles.portal, filter.portal));
    if (filter?.ids?.length) conditions.push(inArray(backofficeRoles.id, [...filter.ids]));

    const roleRows = await runner
      .select()
      .from(backofficeRoles)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(backofficeRoles.portal), asc(backofficeRoles.name));

    if (!roleRows.length) return [];
    const joinRows = await runner
      .select({
        roleId: backofficeRoleResponsibilities.roleId,
        id: backofficeResponsibilities.id,
        name: backofficeResponsibilities.name,
        status: backofficeResponsibilities.status,
      })
      .from(backofficeRoleResponsibilities)
      .innerJoin(
        backofficeResponsibilities,
        eq(backofficeRoleResponsibilities.responsibilityId, backofficeResponsibilities.id),
      )
      .where(
        inArray(
          backofficeRoleResponsibilities.roleId,
          roleRows.map((r) => r.id),
        ),
      )
      .orderBy(asc(backofficeResponsibilities.name));

    const map = new Map<
      string,
      Array<{ id: string; name: string; status: "active" | "disabled" }>
    >();
    for (const j of joinRows) {
      const list = map.get(j.roleId) ?? [];
      list.push({ id: j.id, name: j.name, status: j.status });
      map.set(j.roleId, list);
    }

    return roleRows.map((r) => ({
      id: r.id,
      portal: r.portal,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      status: r.status,
      responsibilities: map.get(r.id) ?? [],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async function permissionsForResponsibilities(
    runner: Pick<Database["db"], "select">,
    responsibilityIds: readonly string[],
  ): Promise<ResponsibilityPermissionInput[]> {
    if (!responsibilityIds.length) return [];
    const rows = await runner
      .select({
        permission: backofficeResponsibilityPermissions.permission,
        scope: backofficeResponsibilityPermissions.scope,
      })
      .from(backofficeResponsibilityPermissions)
      .where(inArray(backofficeResponsibilityPermissions.responsibilityId, [...responsibilityIds]));
    return rows.map((r) => ({ permission: r.permission, scopes: r.scope ?? null }));
  }

  return {
    async listResponsibilities() {
      return loadResponsibilities(db);
    },

    async createResponsibility(
      context: AuditContext,
      actorPermissions: readonly EffectivePermission[] | undefined,
      input: {
        name: string;
        description: string;
        permissions: ResponsibilityPermissionInput[];
      },
    ): Promise<ResponsibilityDto> {
      assertCanGrantAll(actorPermissions, input.permissions);
      return db.transaction(async (tx) => {
        const [dup] = await tx
          .select({ id: backofficeResponsibilities.id })
          .from(backofficeResponsibilities)
          .where(eq(sql`lower(${backofficeResponsibilities.name})`, input.name.toLowerCase()));
        if (dup) {
          throw new ApplicationError(
            409,
            "CONFLICT",
            "A responsibility with this name already exists",
            ["name"],
            {
              reason: "ADMIN_ROLES_RESPONSIBILITY_CREATE_NAME_EXISTS",
              fieldErrors: { name: "Responsibility name already exists" },
            },
          );
        }
        const [created] = await tx
          .insert(backofficeResponsibilities)
          .values({
            name: input.name,
            description: input.description,
            isSystem: false,
            status: "active",
          })
          .returning();

        if (input.permissions.length) {
          await tx.insert(backofficeResponsibilityPermissions).values(
            input.permissions.map((p) => ({
              responsibilityId: created!.id,
              permission: p.permission,
              scope: p.scopes && p.scopes.length > 0 ? p.scopes : null,
            })),
          );
        }
        const [dto] = await loadResponsibilities(tx, [created!.id]);
        await appendAudit(
          tx,
          context,
          "roles.responsibility.create",
          created!.id,
          undefined,
          undefined,
          { before: null, after: dto },
        );
        return dto!;
      });
    },

    async updateResponsibility(
      context: AuditContext,
      actorPermissions: readonly EffectivePermission[] | undefined,
      id: string,
      input: {
        name?: string;
        description?: string;
        status?: "active" | "disabled";
        permissions?: ResponsibilityPermissionInput[];
      },
    ): Promise<ResponsibilityDto> {
      if (input.permissions) assertCanGrantAll(actorPermissions, input.permissions);
      return db.transaction(async (tx) => {
        const [before] = await loadResponsibilities(tx, [id]);
        if (!before) {
          throw new ApplicationError(404, "NOT_FOUND", "Responsibility not found", undefined, {
            reason: "ADMIN_ROLES_RESPONSIBILITY_NOT_FOUND",
          });
        }
        if (before.isSystem) {
          if (
            (input.name !== undefined && input.name !== before.name) ||
            input.status === "disabled" ||
            (input.permissions !== undefined && input.permissions.length === 0)
          ) {
            throw new ApplicationError(
              409,
              "SYSTEM_IMMUTABLE",
              "System responsibilities cannot be renamed, emptied, or disabled",
              undefined,
              { reason: "ADMIN_ROLES_RESPONSIBILITY_SYSTEM_IMMUTABLE" },
            );
          }
        }
        if (input.name && input.name.toLowerCase() !== before.name.toLowerCase()) {
          const [dup] = await tx
            .select({ id: backofficeResponsibilities.id })
            .from(backofficeResponsibilities)
            .where(eq(sql`lower(${backofficeResponsibilities.name})`, input.name.toLowerCase()));
          if (dup && dup.id !== id) {
            throw new ApplicationError(
              409,
              "CONFLICT",
              "A responsibility with this name already exists",
              ["name"],
              {
                reason: "ADMIN_ROLES_RESPONSIBILITY_UPDATE_NAME_EXISTS",
                fieldErrors: { name: "Responsibility name already exists" },
              },
            );
          }
        }
        await tx
          .update(backofficeResponsibilities)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            updatedAt: new Date(),
          })
          .where(eq(backofficeResponsibilities.id, id));

        if (input.permissions !== undefined) {
          await tx
            .delete(backofficeResponsibilityPermissions)
            .where(eq(backofficeResponsibilityPermissions.responsibilityId, id));
          if (input.permissions.length) {
            await tx.insert(backofficeResponsibilityPermissions).values(
              input.permissions.map((p) => ({
                responsibilityId: id,
                permission: p.permission,
                scope: p.scopes && p.scopes.length > 0 ? p.scopes : null,
              })),
            );
          }
        }
        const [after] = await loadResponsibilities(tx, [id]);
        await appendAudit(tx, context, "roles.responsibility.update", id, undefined, undefined, {
          before,
          after,
        });
        return after!;
      });
    },

    async listRoles(portal?: Portal) {
      return loadRoles(db, { portal });
    },

    async createRole(
      context: AuditContext,
      actorPermissions: readonly EffectivePermission[] | undefined,
      input: {
        portal: Portal;
        name: string;
        description: string;
        responsibilityIds: string[];
      },
    ): Promise<RoleDto> {
      return db.transaction(async (tx) => {
        if (input.responsibilityIds.length) {
          const found = await tx
            .select({ id: backofficeResponsibilities.id })
            .from(backofficeResponsibilities)
            .where(inArray(backofficeResponsibilities.id, input.responsibilityIds));
          if (found.length !== new Set(input.responsibilityIds).size) {
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              "Unknown responsibility selected",
              ["responsibilityIds"],
              {
                reason: "ADMIN_ROLES_ROLE_CREATE_RESP_UNKNOWN",
                fieldErrors: { responsibilityIds: "One or more responsibilities do not exist" },
              },
            );
          }
          const perms = await permissionsForResponsibilities(tx, input.responsibilityIds);
          assertCanGrantAll(actorPermissions, perms);
        }

        const [dup] = await tx
          .select({ id: backofficeRoles.id })
          .from(backofficeRoles)
          .where(
            and(
              eq(backofficeRoles.portal, input.portal),
              eq(sql`lower(${backofficeRoles.name})`, input.name.toLowerCase()),
            ),
          );
        if (dup) {
          throw new ApplicationError(
            409,
            "CONFLICT",
            "A role with this name already exists in this portal",
            ["name"],
            {
              reason: "ADMIN_ROLES_ROLE_CREATE_NAME_EXISTS",
              fieldErrors: { name: "Role name already exists in this portal" },
            },
          );
        }

        const [created] = await tx
          .insert(backofficeRoles)
          .values({
            portal: input.portal,
            name: input.name,
            description: input.description,
            isSystem: false,
            status: "active",
          })
          .returning();

        if (input.responsibilityIds.length) {
          await tx.insert(backofficeRoleResponsibilities).values(
            [...new Set(input.responsibilityIds)].map((responsibilityId) => ({
              roleId: created!.id,
              responsibilityId,
            })),
          );
        }
        const [dto] = await loadRoles(tx, { ids: [created!.id] });
        await appendAudit(tx, context, "roles.role.create", created!.id, undefined, undefined, {
          before: null,
          after: dto,
        });
        return dto!;
      });
    },

    async updateRole(
      context: AuditContext,
      actorPermissions: readonly EffectivePermission[] | undefined,
      id: string,
      input: {
        name?: string;
        description?: string;
        status?: "active" | "disabled";
        responsibilityIds?: string[];
      },
    ): Promise<RoleDto> {
      return db.transaction(async (tx) => {
        const [before] = await loadRoles(tx, { ids: [id] });
        if (!before) {
          throw new ApplicationError(404, "NOT_FOUND", "Role not found", undefined, {
            reason: "ADMIN_ROLES_ROLE_UPDATE_NOT_FOUND",
          });
        }
        if (before.isSystem) {
          if (
            (input.name !== undefined && input.name !== before.name) ||
            input.status === "disabled" ||
            (input.responsibilityIds !== undefined && input.responsibilityIds.length === 0)
          ) {
            throw new ApplicationError(
              409,
              "SYSTEM_IMMUTABLE",
              "System roles cannot be renamed, emptied, or disabled",
              undefined,
              { reason: "ADMIN_ROLES_ROLE_SYSTEM_IMMUTABLE" },
            );
          }
        }
        if (input.responsibilityIds !== undefined) {
          if (input.responsibilityIds.length) {
            const found = await tx
              .select({ id: backofficeResponsibilities.id })
              .from(backofficeResponsibilities)
              .where(inArray(backofficeResponsibilities.id, input.responsibilityIds));
            if (found.length !== new Set(input.responsibilityIds).size) {
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Unknown responsibility selected",
                ["responsibilityIds"],
                {
                  reason: "ADMIN_ROLES_ROLE_UPDATE_RESP_UNKNOWN",
                  fieldErrors: { responsibilityIds: "One or more responsibilities do not exist" },
                },
              );
            }
            const perms = await permissionsForResponsibilities(tx, input.responsibilityIds);
            assertCanGrantAll(actorPermissions, perms);
          }
        }
        if (input.name && input.name.toLowerCase() !== before.name.toLowerCase()) {
          const [dup] = await tx
            .select({ id: backofficeRoles.id })
            .from(backofficeRoles)
            .where(
              and(
                eq(backofficeRoles.portal, before.portal),
                eq(sql`lower(${backofficeRoles.name})`, input.name.toLowerCase()),
              ),
            );
          if (dup && dup.id !== id) {
            throw new ApplicationError(
              409,
              "CONFLICT",
              "A role with this name already exists in this portal",
              ["name"],
              {
                reason: "ADMIN_ROLES_ROLE_UPDATE_NAME_EXISTS",
                fieldErrors: { name: "Role name already exists in this portal" },
              },
            );
          }
        }

        await tx
          .update(backofficeRoles)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            updatedAt: new Date(),
          })
          .where(eq(backofficeRoles.id, id));

        if (input.responsibilityIds !== undefined) {
          await tx
            .delete(backofficeRoleResponsibilities)
            .where(eq(backofficeRoleResponsibilities.roleId, id));
          if (input.responsibilityIds.length) {
            await tx.insert(backofficeRoleResponsibilities).values(
              [...new Set(input.responsibilityIds)].map((responsibilityId) => ({
                roleId: id,
                responsibilityId,
              })),
            );
          }
        }
        const [after] = await loadRoles(tx, { ids: [id] });
        await appendAudit(tx, context, "roles.role.update", id, undefined, undefined, {
          before,
          after,
        });
        return after!;
      });
    },

    async listRoleEmployees(roleId: string) {
      const [role] = await db
        .select({ id: backofficeRoles.id })
        .from(backofficeRoles)
        .where(eq(backofficeRoles.id, roleId));
      if (!role) {
        throw new ApplicationError(404, "NOT_FOUND", "Role not found", undefined, {
          reason: "ADMIN_ROLES_ROLE_EMPLOYEES_NOT_FOUND",
        });
      }
      const rows = await db
        .select({
          userId: backofficeUsers.id,
          email: backofficeUsers.email,
          name: backofficeUsers.name,
          status: backofficeUserRoles.status,
          grantedBy: backofficeUserRoles.grantedBy,
          grantedAt: backofficeUserRoles.grantedAt,
          revokedAt: backofficeUserRoles.revokedAt,
        })
        .from(backofficeUserRoles)
        .innerJoin(backofficeUsers, eq(backofficeUserRoles.userId, backofficeUsers.id))
        .where(eq(backofficeUserRoles.roleId, roleId))
        .orderBy(asc(backofficeUsers.name));

      return rows.map((r) => ({
        userId: r.userId,
        email: r.email,
        name: r.name,
        status: r.status,
        grantedBy: r.grantedBy,
        grantedAt: r.grantedAt.toISOString(),
        revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
      }));
    },

    async listUsersWithRoles() {
      const users = await db
        .select({
          id: backofficeUsers.id,
          email: backofficeUsers.email,
          name: backofficeUsers.name,
          role: backofficeUsers.role,
          disabledAt: backofficeUsers.disabledAt,
        })
        .from(backofficeUsers)
        .orderBy(asc(backofficeUsers.name));

      const assignments = await db
        .select({
          userId: backofficeUserRoles.userId,
          roleId: backofficeRoles.id,
          roleName: backofficeRoles.name,
          portal: backofficeRoles.portal,
          status: backofficeUserRoles.status,
          grantedAt: backofficeUserRoles.grantedAt,
        })
        .from(backofficeUserRoles)
        .innerJoin(backofficeRoles, eq(backofficeUserRoles.roleId, backofficeRoles.id))
        .orderBy(asc(backofficeRoles.name));

      const byUser = new Map<
        string,
        Array<{
          roleId: string;
          roleName: string;
          portal: Portal;
          status: "active" | "revoked";
          grantedAt: string;
        }>
      >();
      for (const a of assignments) {
        const list = byUser.get(a.userId) ?? [];
        list.push({
          roleId: a.roleId,
          roleName: a.roleName,
          portal: a.portal,
          status: a.status,
          grantedAt: a.grantedAt.toISOString(),
        });
        byUser.set(a.userId, list);
      }

      return users.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        disabled: Boolean(u.disabledAt),
        roles: byUser.get(u.id) ?? [],
      }));
    },

    async assignUserRole(
      context: AuditContext,
      actorPermissions: readonly EffectivePermission[] | undefined,
      userId: string,
      roleId: string,
    ) {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .select({ id: backofficeUsers.id })
          .from(backofficeUsers)
          .where(eq(backofficeUsers.id, userId));
        if (!user) {
          throw new ApplicationError(404, "NOT_FOUND", "User not found", undefined, {
            reason: "ADMIN_ROLES_USER_NOT_FOUND",
          });
        }
        const [role] = await loadRoles(tx, { ids: [roleId] });
        if (!role) {
          throw new ApplicationError(404, "NOT_FOUND", "Role not found", undefined, {
            reason: "ADMIN_ROLES_ASSIGN_ROLE_NOT_FOUND",
          });
        }
        if (role.portal === "sales") {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Sales portal roles cannot be assigned to back-office users",
            ["roleId"],
            {
              reason: "ADMIN_ROLES_SALES_PORTAL_FORBIDDEN",
              fieldErrors: { roleId: "Sales portal roles cannot be assigned to back-office users" },
            },
          );
        }
        const perms = await permissionsForResponsibilities(
          tx,
          role.responsibilities.map((r) => r.id),
        );
        assertCanGrantAll(actorPermissions, perms);

        const [existing] = await tx
          .select()
          .from(backofficeUserRoles)
          .where(
            and(eq(backofficeUserRoles.userId, userId), eq(backofficeUserRoles.roleId, roleId)),
          );

        const now = new Date();
        await tx
          .insert(backofficeUserRoles)
          .values({
            userId,
            roleId,
            grantedBy: context.actor?.id ?? null,
            grantedAt: now,
            status: "active",
            revokedBy: null,
            revokedAt: null,
          })
          .onConflictDoUpdate({
            target: [backofficeUserRoles.userId, backofficeUserRoles.roleId],
            set: {
              grantedBy: context.actor?.id ?? null,
              grantedAt: now,
              status: "active",
              revokedBy: null,
              revokedAt: null,
            },
          });

        const after = { userId, roleId, status: "active" as const };
        await appendAudit(
          tx,
          context,
          "roles.user_role.assign",
          `${userId}:${roleId}`,
          undefined,
          undefined,
          {
            before: existing ? { userId, roleId, status: existing.status } : null,
            after,
          },
        );
        return after;
      });
    },

    async revokeUserRole(context: AuditContext, userId: string, roleId: string) {
      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(backofficeUserRoles)
          .where(
            and(eq(backofficeUserRoles.userId, userId), eq(backofficeUserRoles.roleId, roleId)),
          );
        if (!existing) {
          throw new ApplicationError(
            404,
            "NOT_FOUND",
            "User role assignment not found",
            undefined,
            {
              reason: "ADMIN_ROLES_ASSIGNMENT_NOT_FOUND",
            },
          );
        }
        const now = new Date();
        await tx
          .update(backofficeUserRoles)
          .set({
            status: "revoked",
            revokedBy: context.actor?.id ?? null,
            revokedAt: now,
          })
          .where(
            and(eq(backofficeUserRoles.userId, userId), eq(backofficeUserRoles.roleId, roleId)),
          );

        const after = { userId, roleId, status: "revoked" as const };
        await appendAudit(
          tx,
          context,
          "roles.user_role.revoke",
          `${userId}:${roleId}`,
          undefined,
          undefined,
          {
            before: { userId, roleId, status: existing.status },
            after,
          },
        );
        return after;
      });
    },

    async whoCan(permission: string, scope?: string) {
      const rows = await db
        .select({
          userId: backofficeUsers.id,
          email: backofficeUsers.email,
          name: backofficeUsers.name,
          roleId: backofficeRoles.id,
          roleName: backofficeRoles.name,
          portal: backofficeRoles.portal,
          responsibilityName: backofficeResponsibilities.name,
          perm: backofficeResponsibilityPermissions.permission,
          scope: backofficeResponsibilityPermissions.scope,
        })
        .from(backofficeUserRoles)
        .innerJoin(backofficeUsers, eq(backofficeUserRoles.userId, backofficeUsers.id))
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
          and(
            eq(backofficeUserRoles.status, "active"),
            eq(backofficeResponsibilityPermissions.permission, permission),
          ),
        )
        .orderBy(asc(backofficeUsers.name));

      const grouped = new Map<
        string,
        {
          userId: string;
          email: string;
          name: string;
          grants: Array<{
            roleId: string;
            roleName: string;
            portal: Portal;
            responsibilityName: string;
            scopes: string[] | null;
          }>;
        }
      >();

      for (const r of rows) {
        const eff = mergePermissionGrants([{ permission: r.perm, scopes: r.scope ?? null }]);
        if (!hasPermission(eff, permission, scope)) continue;
        const entry = grouped.get(r.userId) ?? {
          userId: r.userId,
          email: r.email,
          name: r.name,
          grants: [],
        };
        entry.grants.push({
          roleId: r.roleId,
          roleName: r.roleName,
          portal: r.portal,
          responsibilityName: r.responsibilityName,
          scopes: r.scope ?? null,
        });
        grouped.set(r.userId, entry);
      }

      return [...grouped.values()];
    },
  };
}

export type RolesRepository = ReturnType<typeof createRolesRepository>;
