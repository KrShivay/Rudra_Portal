import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { adminSchema, backofficeUsers } from "../../platform/db-schema.js";

export const backofficeResponsibilities = adminSchema.table(
  "backoffice_responsibilities",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    description: text().notNull().default(""),
    isSystem: boolean("is_system").notNull().default(false),
    status: text({ enum: ["active", "disabled"] })
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("backoffice_responsibilities_name_lower_idx").on(sql`lower(${table.name})`),
    check(
      "backoffice_responsibilities_status_check",
      sql`${table.status} in ('active','disabled')`,
    ),
  ],
);

export const backofficeResponsibilityPermissions = adminSchema.table(
  "backoffice_responsibility_permissions",
  {
    id: uuid().primaryKey().defaultRandom(),
    responsibilityId: uuid("responsibility_id")
      .notNull()
      .references(() => backofficeResponsibilities.id),
    permission: text().notNull(),
    scope: text().array(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("backoffice_resp_perm_unique_idx").on(table.responsibilityId, table.permission),
  ],
);

export const backofficeRoles = adminSchema.table(
  "backoffice_roles",
  {
    id: uuid().primaryKey().defaultRandom(),
    portal: text({ enum: ["admin", "kyc", "support", "sales"] }).notNull(),
    name: text().notNull(),
    description: text().notNull().default(""),
    isSystem: boolean("is_system").notNull().default(false),
    status: text({ enum: ["active", "disabled"] })
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("backoffice_roles_portal_name_lower_idx").on(
      table.portal,
      sql`lower(${table.name})`,
    ),
    check(
      "backoffice_roles_portal_check",
      sql`${table.portal} in ('admin','kyc','support','sales')`,
    ),
    check("backoffice_roles_status_check", sql`${table.status} in ('active','disabled')`),
  ],
);

export const backofficeRoleResponsibilities = adminSchema.table(
  "backoffice_role_responsibilities",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => backofficeRoles.id),
    responsibilityId: uuid("responsibility_id")
      .notNull()
      .references(() => backofficeResponsibilities.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.roleId, table.responsibilityId] })],
);

export const backofficeUserRoles = adminSchema.table(
  "backoffice_user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => backofficeUsers.id),
    roleId: uuid("role_id")
      .notNull()
      .references(() => backofficeRoles.id),
    grantedBy: uuid("granted_by").references(() => backofficeUsers.id),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    status: text({ enum: ["active", "revoked"] })
      .notNull()
      .default("active"),
    revokedBy: uuid("revoked_by").references(() => backofficeUsers.id),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.roleId] }),
    check("backoffice_user_roles_status_check", sql`${table.status} in ('active','revoked')`),
  ],
);
