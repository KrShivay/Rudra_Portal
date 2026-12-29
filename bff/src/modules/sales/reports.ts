import {
  compileLookup,
  compileReport,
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
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import {
  salesEmployees as employees,
  salesReportDefinitions as definitions,
  salesReportVersions as versions,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import { istDateString } from "../sdk/attendance.js";
import { SALES_CLIENT_ID, sdkOptionItems } from "../sdk/schema.js";
import { visibleEmployeeIdsSubquery } from "./visibility.js";

export type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];
export type ReportViewer = { employeeId: string; permissions: readonly string[] };
type Version = typeof versions.$inferSelect;
export type Report = Version & { parsed: ReportConfig };

/** Deeper pages would only make the database count rows that nobody reads. */
const maxOffset = 10_000;

const hidden = () =>
  new ApplicationError(404, "SALES_REPORT_NOT_FOUND", "Report unavailable", {
    reason: "SALES_REPORT_HIDDEN_OR_UNKNOWN",
  });

/** Published reports shared with the viewer's role. */
function published(tx: Tx, viewer: ReportViewer, reportId?: string) {
  return tx
    .select({ version: versions })
    .from(definitions)
    .innerJoin(
      versions,
      and(eq(versions.id, definitions.publishedVersionId), eq(versions.reportId, definitions.id)),
    )
    .innerJoin(employees, eq(employees.id, viewer.employeeId))
    .where(
      and(
        eq(definitions.status, "active"),
        sql`${employees.roleId} = any(${versions.roleIds})`,
        reportId ? eq(definitions.id, reportId) : undefined,
      ),
    )
    .orderBy(asc(versions.sort), asc(versions.nameEn), asc(versions.reportId));
}

/** The role alone is not enough: the data itself must be allowed too. */
const mayRead = (viewer: ReportViewer, config: ReportConfig) =>
  viewer.permissions.includes(REPORT_DATASETS[config.dataset]!.permission);

export async function openReport(
  tx: Tx,
  viewer: ReportViewer,
  reportId: string,
  versionId?: string,
) {
  const [row] = await published(tx, viewer, reportId);
  if (!row) throw hidden();
  const config = reportConfigSchema.safeParse(row.version.config);
  if (!config.success)
    throw new ApplicationError(404, "SALES_REPORT_NOT_FOUND", "Report configuration is invalid", {
      reason: "SALES_REPORT_CONFIG_INVALID",
    });
  if (!mayRead(viewer, config.data)) throw hidden();
  if (versionId && versionId !== row.version.id)
    throw new ApplicationError(409, "SALES_REPORT_CHANGED", "Report was updated", {
      reason: "SALES_REPORT_VERSION_CHANGED",
    });
  return { ...row.version, parsed: config.data } satisfies Report;
}

/**
 * A background file is made from the version it was asked with, even if a newer one was
 * published since. The role, the status and the right to the data are checked again.
 */
export async function openRequestedVersion(tx: Tx, viewer: ReportViewer, versionId: string) {
  const [row] = await tx
    .select({ version: versions })
    .from(versions)
    .innerJoin(definitions, eq(definitions.id, versions.reportId))
    .innerJoin(employees, eq(employees.id, viewer.employeeId))
    .where(
      and(
        eq(versions.id, versionId),
        eq(definitions.status, "active"),
        eq(employees.status, "active"),
        sql`${employees.roleId} = any(${versions.roleIds})`,
      ),
    );
  const config = row && reportConfigSchema.safeParse(row.version.config);
  if (!config?.success || !mayRead(viewer, config.data)) return undefined;
  return { ...row!.version, parsed: config.data } satisfies Report;
}

/** Refuses wrong filters before the work is queued. */
export function checkReportInput(report: Report, viewer: ReportViewer, input: ReportInput) {
  compiled(report.parsed, () =>
    compileReport(report.parsed, input, scopeOf(viewer), { limit: 1, offset: 0 }),
  );
}

/** All rows of one level for a file, up to `limit`. */
export async function fileRows(
  tx: Tx,
  viewer: ReportViewer,
  { parsed }: Report,
  input: ReportInput,
  limit: number,
  language: MessageLanguage,
) {
  const rows = await query(tx, parsed, () =>
    compileReport(parsed, input, scopeOf(viewer), { limit, offset: 0 }),
  );
  const lists = await optionLists(tx, parsed);
  const depth = input.path?.length ?? 0;
  const view = describeReport(parsed, language, lists, istDateString(Date.now()));
  return {
    columns: view.levels[depth]!.columns,
    rows: reportRows(parsed, depth, rows.slice(0, limit), language, lists).map((row) => row.cells),
    more: rows.length > limit,
  };
}

async function optionLists(tx: Tx, config: ReportConfig): Promise<ReportLists> {
  const keys = reportLists(config);
  if (!keys.length) return {};
  // Disabled options stay: older rows still carry them and need their name.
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

const scopeOf = (viewer: ReportViewer): ReportScope => ({
  visibleEmployeeIds: visibleEmployeeIdsSubquery(viewer.employeeId),
  salesClientId: SALES_CLIENT_ID,
});

function inputError(error: ReportInputError, config: ReportConfig) {
  const days = config.date?.maxDays ?? 0;
  const messages: Record<string, FieldMessage> = {
    required: "FIELD_REPORT_REQUIRED",
    invalid_date: "FIELD_REPORT_DATE",
    invalid_month: "FIELD_REPORT_DATE",
    reversed_range:
      error.field === "date"
        ? { key: "FIELD_REPORT_RANGE", params: { days } }
        : "FIELD_REPORT_VALUE",
    too_long: { key: "FIELD_REPORT_RANGE", params: { days } },
  };
  return new ApplicationError(422, "VALIDATION_ERROR", "Invalid report input", {
    reason: "SALES_REPORT_INPUT_INVALID",
    fieldErrors: { [error.field]: messages[error.problem] ?? "FIELD_REPORT_VALUE" },
  });
}

function compiled(config: ReportConfig, compile: () => ReportSql) {
  try {
    return compile();
  } catch (error) {
    if (error instanceof ReportInputError) throw inputError(error, config);
    throw error;
  }
}

async function query(tx: Tx, config: ReportConfig, compile: () => ReportSql) {
  const { strings, values } = compiled(config, compile);
  try {
    return await tx.execute<Record<string, unknown>>(
      sql(strings as unknown as TemplateStringsArray, ...values),
    );
  } catch (error) {
    const { code, cause } = error as { code?: string; cause?: { code?: string } };
    if ((code ?? cause?.code) !== "57014") throw error;
    throw new ApplicationError(503, "SALES_REPORT_TOO_LARGE", "Report query timed out", {
      reason: "SALES_REPORT_STATEMENT_TIMEOUT",
    });
  }
}

export const named = (version: Version, language: MessageLanguage) => ({
  id: version.reportId,
  versionId: version.id,
  name: language === "hi" ? version.nameHi : version.nameEn,
  group: language === "hi" ? version.groupHi : version.groupEn,
});

export async function listReports(tx: Tx, viewer: ReportViewer, language: MessageLanguage) {
  const rows = await published(tx, viewer);
  return rows
    .filter(({ version }) => {
      const config = reportConfigSchema.safeParse(version.config);
      return config.success && mayRead(viewer, config.data);
    })
    .map(({ version }) => named(version, language));
}

export async function reportDetail(
  tx: Tx,
  viewer: ReportViewer,
  reportId: string,
  language: MessageLanguage,
) {
  const report = await openReport(tx, viewer, reportId);
  const lists = await optionLists(tx, report.parsed);
  return {
    ...named(report, language),
    ...describeReport(report.parsed, language, lists, istDateString(Date.now())),
  };
}

export async function runReport(
  tx: Tx,
  viewer: ReportViewer,
  reportId: string,
  input: ReportInput & { versionId: string; limit: number; cursor?: number },
  language: MessageLanguage,
) {
  const { parsed } = await openReport(tx, viewer, reportId, input.versionId);
  if (!parsed.output.table)
    throw new ApplicationError(409, "SALES_REPORT_FILE_ONLY", "Report has no table", {
      reason: "SALES_REPORT_NO_TABLE",
    });
  const { limit, cursor: offset = 0 } = input;
  const rows = await query(tx, parsed, () =>
    compileReport(parsed, input, scopeOf(viewer), { limit, offset }),
  );
  const lists = await optionLists(tx, parsed);
  const more = rows.length > limit;
  const next = offset + limit;
  return {
    items: reportRows(parsed, input.path?.length ?? 0, rows.slice(0, limit), language, lists),
    nextCursor: more && next < maxOffset ? next : null,
    capped: more && next >= maxOffset,
  };
}

export async function reportLookup(
  tx: Tx,
  viewer: ReportViewer,
  reportId: string,
  input: { versionId: string; filter: string; search?: string },
) {
  const { parsed } = await openReport(tx, viewer, reportId, input.versionId);
  const rows = await query(tx, parsed, () =>
    compileLookup(parsed, input.filter, input.search, scopeOf(viewer)),
  );
  return { items: rows.map((row) => ({ value: String(row.value), label: String(row.label) })) };
}
