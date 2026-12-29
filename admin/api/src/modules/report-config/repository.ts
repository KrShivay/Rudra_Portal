import {
  compileLookup,
  compileReport,
  describeDatasets,
  describeReport,
  REPORT_DATASETS,
  type ReportConfig,
  reportConfigSchema,
  type ReportInput,
  ReportInputError,
  type ReportLists,
  reportLists,
  reportRows,
  type ReportScope,
  type ReportSql,
} from "@rd/server-kit/sales-reports";
import { SALES_CLIENT_ID, visibleEmployeeIdsSql } from "@rd/server-kit/sales-visibility";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  backofficeUsers,
  salesEmployees as employees,
  salesReportDefinitions as definitions,
  salesReportVersions as versions,
  sdkOptionItems,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { reportFieldCode } from "../../platform/validation.js";
import {
  backofficeResponsibilities as responsibilities,
  backofficeResponsibilityPermissions as grants,
  backofficeRoleResponsibilities as roleResponsibilities,
  backofficeRoles as roles,
} from "../roles/schema.js";

type Db = Database["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Version = typeof versions.$inferSelect;
type Definition = typeof definitions.$inferSelect;
export type ReportLanguage = "en" | "hi";
export type ReportContent = {
  nameEn: string;
  nameHi: string;
  groupEn: string;
  groupHi: string;
  sort: number;
  roleIds: string[];
  config: ReportConfig;
};
export type PreviewTarget = { employeeId: string; config: ReportConfig };
type Change = { expectedVersion: number; reason: string };

/** The Sales app and Sales web stop at the same row. */
const maxOffset = 10_000;

/** What each sales role may do now; a role or responsibility that is switched off gives nothing. */
async function salesRoles(tx: Pick<Tx, "select">) {
  const rows = await tx
    .select({ id: roles.id, name: roles.name, permission: grants.permission })
    .from(roles)
    .leftJoin(roleResponsibilities, eq(roleResponsibilities.roleId, roles.id))
    .leftJoin(
      responsibilities,
      and(
        eq(responsibilities.id, roleResponsibilities.responsibilityId),
        eq(responsibilities.status, "active"),
      ),
    )
    .leftJoin(grants, eq(grants.responsibilityId, responsibilities.id))
    .where(and(eq(roles.portal, "sales"), eq(roles.status, "active")))
    .orderBy(asc(roles.name));
  const found = new Map<string, { id: string; name: string; permissions: Set<string> }>();
  for (const { id, name, permission } of rows) {
    const role = found.get(id) ?? { id, name, permissions: new Set<string>() };
    if (permission) role.permissions.add(permission);
    found.set(id, role);
  }
  return found;
}

const mayOpen = (permissions: Set<string>, dataset: string) =>
  permissions.has("sales.reports.read") && permissions.has(REPORT_DATASETS[dataset]!.permission);

/** A report must never be shared with a role that the BFF would refuse anyway. */
async function assertRoles(tx: Tx, roleIds: readonly string[], dataset: string) {
  const known = await salesRoles(tx);
  if (roleIds.some((id) => !known.has(id)))
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "Role is not an active sales role",
      ["roleIds"],
      {
        reason: "REPORT_CONFIG_ROLE_UNKNOWN",
        fieldErrors: { roleIds: "FIELD_REPORT_UNKNOWN_ROLE" },
      },
    );
  if (roleIds.some((id) => !mayOpen(known.get(id)!.permissions, dataset)))
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "Role may not read the data of this report",
      ["roleIds"],
      {
        reason: "REPORT_CONFIG_ROLE_WITHOUT_ACCESS",
        fieldErrors: { roleIds: "FIELD_REPORT_ROLE_NOT_ALLOWED" },
      },
    );
}

async function lockReport(tx: Tx, id: string, expectedVersion: number) {
  const [current] = await tx.select().from(definitions).where(eq(definitions.id, id)).for("update");
  if (!current)
    throw new ApplicationError(404, "NOT_FOUND", "Report not found", undefined, {
      reason: "REPORT_CONFIG_CHANGE_NOT_FOUND",
    });
  if (current.version !== expectedVersion)
    throw new ApplicationError(
      409,
      "VERSION_CONFLICT",
      "Record was modified by another request",
      undefined,
      { reason: "REPORT_CONFIG_STALE_VERSION" },
    );
  return current;
}

const touch = (tx: Tx, current: Definition, changes: Partial<Definition>) =>
  tx
    .update(definitions)
    .set({ ...changes, version: current.version + 1, updatedAt: new Date() })
    .where(eq(definitions.id, current.id));

async function insertVersion(
  tx: Tx,
  reportId: string,
  versionNo: number,
  content: ReportContent,
  context: AuditContext,
) {
  const [saved] = await tx
    .insert(versions)
    .values({
      ...content,
      roleIds: [...new Set(content.roleIds)],
      config: content.config,
      reportId,
      versionNo,
      createdBy: context.actor?.id ?? null,
    })
    .returning();
  return saved!;
}

const summary = (version: Version) => ({
  id: version.id,
  versionNo: version.versionNo,
  nameEn: version.nameEn,
  nameHi: version.nameHi,
  groupEn: version.groupEn,
  groupHi: version.groupHi,
  createdAt: version.createdAt.toISOString(),
});

/** A version saved before a rule changed may no longer be valid; it is then shown without setup. */
function full(version: Version) {
  const config = reportConfigSchema.safeParse(version.config);
  return {
    ...summary(version),
    sort: version.sort,
    roleIds: version.roleIds,
    config: config.success ? config.data : null,
  };
}

const definitionOf = (row: Definition) => ({
  id: row.id,
  status: row.status,
  version: row.version,
  publishedVersionId: row.publishedVersionId,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

async function optionLists(tx: Pick<Tx, "select">, config: ReportConfig): Promise<ReportLists> {
  const keys = reportLists(config);
  if (!keys.length) return {};
  const rows = await tx
    .select()
    .from(sdkOptionItems)
    .where(inArray(sdkOptionItems.listKey, keys))
    .orderBy(asc(sdkOptionItems.sort), asc(sdkOptionItems.labelEn));
  const lists: ReportLists = {};
  for (const row of rows)
    (lists[row.listKey] ??= {})[row.value] = { en: row.labelEn, hi: row.labelHi };
  return lists;
}

const istToday = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function createReportConfigRepository(db: Db) {
  async function options() {
    const datasets = describeDatasets();
    const known = await salesRoles(db);
    return {
      datasets,
      roles: [...known.values()].map(({ id, name, permissions }) => ({
        id,
        name,
        datasets: datasets.map(({ key }) => key).filter((key) => mayOpen(permissions, key)),
      })),
    };
  }

  async function list() {
    const [rows, saved] = await db.transaction(
      async (tx) => [
        await tx.select().from(definitions),
        await tx.select().from(versions).orderBy(asc(versions.versionNo)),
      ],
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
    const latest = new Map(saved.map((version) => [version.reportId, version]));
    const byId = new Map(saved.map((version) => [version.id, version]));
    return {
      items: rows
        .map((row) => ({ row, version: latest.get(row.id)! }))
        .filter(({ version }) => version)
        .sort(
          (a, b) =>
            a.version.groupEn.localeCompare(b.version.groupEn) ||
            a.version.sort - b.version.sort ||
            a.version.nameEn.localeCompare(b.version.nameEn) ||
            a.row.id.localeCompare(b.row.id),
        )
        .map(({ row, version }) => ({
          ...definitionOf(row),
          publishedVersionNo: row.publishedVersionId
            ? byId.get(row.publishedVersionId)!.versionNo
            : null,
          latest: summary(version),
        })),
    };
  }

  async function detail(id: string) {
    const [row] = await db.select().from(definitions).where(eq(definitions.id, id));
    if (!row)
      throw new ApplicationError(404, "NOT_FOUND", "Report not found", undefined, {
        reason: "REPORT_CONFIG_NOT_FOUND",
      });
    const saved = await db
      .select({ version: versions, createdByName: backofficeUsers.name })
      .from(versions)
      .leftJoin(backofficeUsers, eq(backofficeUsers.id, versions.createdBy))
      .where(eq(versions.reportId, id))
      .orderBy(desc(versions.versionNo));
    return {
      ...definitionOf(row),
      latest: full(saved[0]!.version),
      versions: saved.map(({ version, createdByName }) => ({ ...summary(version), createdByName })),
    };
  }

  async function version(id: string, versionId: string) {
    const [row] = await db
      .select()
      .from(versions)
      .where(and(eq(versions.id, versionId), eq(versions.reportId, id)));
    if (!row)
      throw new ApplicationError(404, "NOT_FOUND", "Report version not found", undefined, {
        reason: "REPORT_CONFIG_VERSION_NOT_FOUND",
      });
    return full(row);
  }

  async function create(content: ReportContent, reason: string, context: AuditContext) {
    const id = await db.transaction(async (tx) => {
      await assertRoles(tx, content.roleIds, content.config.dataset);
      const [row] = await tx
        .insert(definitions)
        .values({ createdBy: context.actor?.id ?? null })
        .returning({ id: definitions.id });
      const saved = await insertVersion(tx, row!.id, 1, content, context);
      await appendAudit(tx, context, "report_config.create", row!.id, reason, undefined, {
        versionId: saved.id,
        versionNo: 1,
      });
      return row!.id;
    });
    return detail(id);
  }

  /** Every save is a new version; the published one keeps running until the next publish. */
  async function save(id: string, content: ReportContent, change: Change, context: AuditContext) {
    await db.transaction(async (tx) => {
      const current = await lockReport(tx, id, change.expectedVersion);
      await assertRoles(tx, content.roleIds, content.config.dataset);
      const [last] = await tx
        .select({ no: versions.versionNo })
        .from(versions)
        .where(eq(versions.reportId, id))
        .orderBy(desc(versions.versionNo))
        .limit(1);
      const versionNo = (last?.no ?? 0) + 1;
      const saved = await insertVersion(tx, id, versionNo, content, context);
      await touch(tx, current, {});
      await appendAudit(tx, context, "report_config.save", id, change.reason, undefined, {
        versionId: saved.id,
        versionNo,
      });
    });
    return detail(id);
  }

  /** Publishing an older version is the rollback. */
  async function publish(id: string, versionId: string, change: Change, context: AuditContext) {
    await db.transaction(async (tx) => {
      const current = await lockReport(tx, id, change.expectedVersion);
      if (current.status !== "active")
        throw new ApplicationError(409, "CONFLICT", "Report is archived", undefined, {
          reason: "REPORT_CONFIG_PUBLISH_ARCHIVED",
        });
      const saved = await tx.select().from(versions).where(eq(versions.reportId, id));
      const target = saved.find((row) => row.id === versionId);
      if (!target)
        throw new ApplicationError(404, "NOT_FOUND", "Report version not found", undefined, {
          reason: "REPORT_CONFIG_PUBLISH_VERSION_NOT_FOUND",
        });
      if (current.publishedVersionId === versionId)
        throw new ApplicationError(409, "CONFLICT", "Version is already published", undefined, {
          reason: "REPORT_CONFIG_ALREADY_PUBLISHED",
        });
      const config = reportConfigSchema.safeParse(target.config);
      if (!config.success)
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "Version no longer follows the report rules",
          ["versionId"],
          {
            reason: "REPORT_CONFIG_PUBLISH_INVALID",
            fieldErrors: { versionId: "FIELD_REPORT_OUTDATED_VERSION" },
          },
        );
      if (!target.roleIds.length)
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "Choose at least one role before publishing",
          ["roleIds"],
          {
            reason: "REPORT_CONFIG_PUBLISH_WITHOUT_ROLES",
            fieldErrors: { roleIds: "FIELD_REPORT_ROLE_REQUIRED" },
          },
        );
      await assertRoles(tx, target.roleIds, config.data.dataset);
      await touch(tx, current, { publishedVersionId: versionId });
      const previous = saved.find((row) => row.id === current.publishedVersionId);
      const rollback = previous !== undefined && target.versionNo < previous.versionNo;
      await appendAudit(
        tx,
        context,
        rollback ? "report_config.rollback" : "report_config.publish",
        id,
        change.reason,
        undefined,
        { versionId, versionNo: target.versionNo, previousVersionNo: previous?.versionNo ?? null },
      );
    });
    return detail(id);
  }

  async function setStatus(
    id: string,
    status: "active" | "archived",
    change: Change,
    context: AuditContext,
  ) {
    await db.transaction(async (tx) => {
      const current = await lockReport(tx, id, change.expectedVersion);
      if (current.status === status)
        throw new ApplicationError(409, "CONFLICT", "Report already has this status", undefined, {
          reason: "REPORT_CONFIG_STATUS_UNCHANGED",
        });
      // A restored report stays hidden until someone publishes it again.
      await touch(tx, current, { status, publishedVersionId: null });
      await appendAudit(
        tx,
        context,
        status === "archived" ? "report_config.archive" : "report_config.restore",
        id,
        change.reason,
      );
    });
    return detail(id);
  }

  /**
   * Runs an unsaved setup exactly as the chosen employee would see it: the same engine,
   * the same visibility rule and the same permission check. The audit names the employee
   * and the data set, never the filters.
   */
  async function preview<T>(
    action: string,
    { employeeId, config }: PreviewTarget,
    context: AuditContext,
    load: (tx: Tx, scope: ReportScope) => Promise<T>,
  ) {
    const result = await db.transaction(
      async (tx) => {
        const [employee] = await tx
          .select({ roleId: employees.roleId, status: employees.status })
          .from(employees)
          .where(eq(employees.id, employeeId));
        if (employee?.status !== "active")
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "Choose an active employee",
            ["employeeId"],
            {
              reason: "REPORT_CONFIG_PREVIEW_EMPLOYEE",
              fieldErrors: { employeeId: "FIELD_REPORT_EMPLOYEE_INACTIVE" },
            },
          );
        const role = (await salesRoles(tx)).get(employee.roleId);
        if (!role || !mayOpen(role.permissions, config.dataset))
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "This employee may not read the data of this report",
            ["employeeId"],
            {
              reason: "REPORT_CONFIG_PREVIEW_WITHOUT_ACCESS",
              fieldErrors: { employeeId: "FIELD_REPORT_EMPLOYEE_NOT_ALLOWED" },
            },
          );
        const { strings, values } = visibleEmployeeIdsSql(employeeId);
        return load(tx, {
          visibleEmployeeIds: sql(strings as unknown as TemplateStringsArray, ...values),
          salesClientId: SALES_CLIENT_ID,
        });
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
    await appendAudit(
      db,
      context,
      `report_config.preview_${action}`,
      employeeId,
      undefined,
      undefined,
      { dataset: config.dataset },
    );
    return result;
  }

  async function query(tx: Tx, compile: () => ReportSql) {
    let compiled: ReportSql;
    try {
      compiled = compile();
    } catch (error) {
      if (!(error instanceof ReportInputError)) throw error;
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid report input", [error.field], {
        reason: "REPORT_CONFIG_PREVIEW_INPUT",
        fieldErrors: { [error.field]: reportFieldCode(error.problem) },
      });
    }
    try {
      return await tx.execute<Record<string, unknown>>(
        sql(compiled.strings as unknown as TemplateStringsArray, ...compiled.values),
      );
    } catch (error) {
      const { code, cause } = error as { code?: string; cause?: { code?: string } };
      if ((code ?? cause?.code) !== "57014") throw error;
      throw new ApplicationError(503, "REPORT_TOO_LARGE", "Report query timed out", undefined, {
        reason: "REPORT_CONFIG_PREVIEW_TIMEOUT",
      });
    }
  }

  const previewDefinition = (
    target: PreviewTarget,
    language: ReportLanguage,
    context: AuditContext,
  ) =>
    preview("open", target, context, async (tx) =>
      describeReport(target.config, language, await optionLists(tx, target.config), istToday()),
    );

  const previewRun = (
    target: PreviewTarget,
    input: ReportInput & { limit: number; cursor?: number },
    language: ReportLanguage,
    context: AuditContext,
  ) =>
    preview("run", target, context, async (tx, scope) => {
      const { limit, cursor: offset = 0 } = input;
      const { config } = target;
      const rows = await query(tx, () => compileReport(config, input, scope, { limit, offset }));
      const lists = await optionLists(tx, config);
      const more = rows.length > limit;
      const next = offset + limit;
      return {
        items: reportRows(config, input.path?.length ?? 0, rows.slice(0, limit), language, lists),
        nextCursor: more && next < maxOffset ? next : null,
        capped: more && next >= maxOffset,
      };
    });

  const previewLookup = (
    target: PreviewTarget,
    input: { filter: string; search?: string },
    context: AuditContext,
  ) =>
    preview("lookup", target, context, async (tx, scope) => {
      const rows = await query(tx, () =>
        compileLookup(target.config, input.filter, input.search, scope),
      );
      return { items: rows.map((row) => ({ value: String(row.value), label: String(row.label) })) };
    });

  return {
    options,
    list,
    detail,
    version,
    create,
    save,
    publish,
    setStatus,
    previewDefinition,
    previewRun,
    previewLookup,
  };
}
