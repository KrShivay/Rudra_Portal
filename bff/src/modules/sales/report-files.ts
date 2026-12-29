import type { ReportCellType, ReportInput } from "@rd/server-kit/sales-reports";
import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import {
  salesEmployees as employees,
  salesReportExports as exports,
  salesReportVersions as versions,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { createKeyring } from "../../platform/keyring.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import { seal, unseal } from "../../platform/sealed.js";
import { csvCell } from "../reports/csv.js";
import { loadPermissions } from "./repository.js";
import {
  checkReportInput,
  fileRows,
  named,
  openReport,
  openRequestedVersion,
  type ReportViewer,
  type Tx,
} from "./reports.js";

type Db = Database["db"];
type Keyring = ReturnType<typeof createKeyring>;
export type FileRequest = ReportInput & { versionId: string };

const downloadRows = 10_000;
const backgroundRows = 50_000;
const keepHours = 24;
const maxAttempts = 3;
/** Longer than the statement limit below, so a live run is never taken over. */
const staleMinutes = 10;

const istTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  dateStyle: "short",
  timeStyle: "medium",
});

function fileCell(type: ReportCellType, value: string | null) {
  if (value === null) return "";
  // Built from digits only, so a negative amount stays a number in the spreadsheet.
  if (type === "money" && /^-?\d+$/.test(value)) {
    const digits = value.replace("-", "").padStart(3, "0");
    return `${value.startsWith("-") ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
  }
  if (type === "number" && /^-?\d+(\.\d+)?$/.test(value)) return value;
  if (type === "datetime") return csvCell(istTime.format(new Date(value)));
  return csvCell(value);
}

export function reportFile(
  columns: readonly { label: string; type: ReportCellType }[],
  rows: readonly (string | null)[][],
) {
  const lines = rows.map((cells) =>
    columns.map(({ type }, i) => fileCell(type, cells[i] ?? null)).join(","),
  );
  const header = columns.map(({ label, type }) =>
    csvCell(type === "money" ? `${label} (₹)` : label),
  );
  return "\uFEFF" + [header.join(","), ...lines].join("\r\n");
}

export async function downloadReport(
  tx: Tx,
  viewer: ReportViewer,
  reportId: string,
  input: FileRequest,
  language: MessageLanguage,
) {
  const report = await openReport(tx, viewer, reportId, input.versionId);
  if (!report.parsed.output.download)
    throw new ApplicationError(409, "SALES_REPORT_NO_FILE", "Report has no download", {
      reason: "SALES_REPORT_DOWNLOAD_OFF",
    });
  const { columns, rows, more } = await fileRows(tx, viewer, report, input, downloadRows, language);
  if (more)
    throw new ApplicationError(409, "SALES_REPORT_FILE_TOO_LONG", "Too many rows for a download", {
      reason: "SALES_REPORT_FILE_ROW_LIMIT",
    });
  return reportFile(columns, rows);
}

type Row = typeof exports.$inferSelect;
function exportItem(
  row: Omit<Row, "requestEnc" | "dataEnc">,
  version: typeof versions.$inferSelect,
  language: MessageLanguage,
  now = new Date(),
) {
  const gone = row.status === "ready" && row.expiresAt! <= now;
  return {
    id: row.id,
    reportId: row.reportId,
    name: named(version, language).name,
    status: gone ? ("expired" as const) : row.status,
    failure: row.failure,
    rowCount: row.rowCount,
    capped: row.capped,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}

/** Everything except the sealed request and file. */
const listed = {
  id: exports.id,
  employeeId: exports.employeeId,
  reportId: exports.reportId,
  versionId: exports.versionId,
  language: exports.language,
  status: exports.status,
  rowCount: exports.rowCount,
  capped: exports.capped,
  failure: exports.failure,
  attempts: exports.attempts,
  createdAt: exports.createdAt,
  startedAt: exports.startedAt,
  finishedAt: exports.finishedAt,
  expiresAt: exports.expiresAt,
};

export function createReportExports(db: Db, keyring: Keyring) {
  async function request(
    tx: Tx,
    viewer: ReportViewer,
    reportId: string,
    input: FileRequest,
    language: MessageLanguage,
  ) {
    const report = await openReport(tx, viewer, reportId, input.versionId);
    if (!report.parsed.output.background)
      throw new ApplicationError(409, "SALES_REPORT_NO_FILE", "Report has no background file", {
        reason: "SALES_REPORT_BACKGROUND_OFF",
      });
    checkReportInput(report, viewer, input);
    const { filters, date, path } = input;
    const [row] = await tx
      .insert(exports)
      .values({
        employeeId: viewer.employeeId,
        reportId,
        versionId: report.id,
        language,
        requestEnc: seal(keyring, JSON.stringify({ filters, date, path })),
      })
      .onConflictDoNothing({
        target: exports.employeeId,
        where: sql`${exports.status} in ('queued', 'running')`,
      })
      .returning(listed);
    if (!row)
      throw new ApplicationError(409, "SALES_REPORT_EXPORT_BUSY", "A file is being prepared", {
        reason: "SALES_REPORT_EXPORT_OPEN",
      });
    return exportItem(row, report, language);
  }

  async function list(tx: Tx, viewer: ReportViewer, language: MessageLanguage) {
    const rows = await tx
      .select({ row: listed, version: versions })
      .from(exports)
      .innerJoin(versions, eq(versions.id, exports.versionId))
      .where(eq(exports.employeeId, viewer.employeeId))
      .orderBy(desc(exports.createdAt), desc(exports.id))
      .limit(20);
    return rows.map(({ row, version }) => exportItem(row, version, language));
  }

  /** Only the person who asked can open the file, and only while they may open the report. */
  async function file(tx: Tx, viewer: ReportViewer, exportId: string) {
    const [row] = await tx
      .select()
      .from(exports)
      .where(and(eq(exports.id, exportId), eq(exports.employeeId, viewer.employeeId)));
    if (!row)
      throw new ApplicationError(404, "SALES_REPORT_EXPORT_NOT_FOUND", "File unavailable", {
        reason: "SALES_REPORT_EXPORT_UNKNOWN",
      });
    if (!(await openRequestedVersion(tx, viewer, row.versionId)))
      throw new ApplicationError(404, "SALES_REPORT_EXPORT_NOT_FOUND", "File unavailable", {
        reason: "SALES_REPORT_EXPORT_RIGHT_LOST",
      });
    if (row.status === "expired" || (row.expiresAt && row.expiresAt <= new Date()))
      throw new ApplicationError(409, "SALES_REPORT_EXPORT_EXPIRED", "File expired", {
        reason: "SALES_REPORT_EXPORT_GONE",
      });
    if (row.status !== "ready" || !row.dataEnc)
      throw new ApplicationError(409, "SALES_REPORT_EXPORT_NOT_READY", "File is not ready", {
        reason: "SALES_REPORT_EXPORT_UNFINISHED",
      });
    return unseal(keyring, row.dataEnc);
  }

  async function build(job: Row) {
    return db.transaction(
      async (tx) => {
        await tx.execute(sql`set local statement_timeout = '120s'`);
        const [employee] = await tx
          .select({ roleId: employees.roleId })
          .from(employees)
          .where(eq(employees.id, job.employeeId));
        const permissions = await loadPermissions(tx, employee!.roleId);
        const viewer = { employeeId: job.employeeId, permissions };
        const report =
          permissions.includes("sales.reports.read") &&
          (await openRequestedVersion(tx, viewer, job.versionId));
        if (!report) return { failure: "not_allowed" as const };
        const input = JSON.parse(unseal(keyring, job.requestEnc!)) as ReportInput;
        const { columns, rows, more } = await fileRows(
          tx,
          viewer,
          report,
          input,
          backgroundRows,
          job.language,
        );
        return { data: reportFile(columns, rows), rowCount: rows.length, capped: more };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }

  /** Takes the oldest waiting request. Returns false when there is none. */
  async function processNext() {
    const now = new Date();
    const stale = new Date(now.getTime() - staleMinutes * 60_000);
    const [job] = await db
      .update(exports)
      .set({ status: "running", startedAt: now, attempts: sql`${exports.attempts} + 1` })
      .where(
        eq(
          exports.id,
          db
            .select({ id: exports.id })
            .from(exports)
            .where(
              or(
                eq(exports.status, "queued"),
                and(eq(exports.status, "running"), lt(exports.startedAt, stale)),
              ),
            )
            .orderBy(asc(exports.createdAt))
            .limit(1)
            .for("update", { skipLocked: true }),
        ),
      )
      .returning();
    if (!job) return false;
    // A slower run of the same request must not overwrite the newer one.
    const mine = and(
      eq(exports.id, job.id),
      eq(exports.status, "running"),
      eq(exports.attempts, job.attempts),
    );
    const fail = (failure: NonNullable<Row["failure"]>) =>
      db
        .update(exports)
        .set({ status: "failed", failure, requestEnc: null, finishedAt: new Date() })
        .where(mine);
    if (job.attempts > maxAttempts) {
      await fail("error");
      return true;
    }
    try {
      const result = await build(job);
      if (result.failure) {
        await fail(result.failure);
        return true;
      }
      const finishedAt = new Date();
      await db
        .update(exports)
        .set({
          status: "ready",
          dataEnc: seal(keyring, result.data),
          requestEnc: null,
          rowCount: result.rowCount,
          capped: result.capped,
          finishedAt,
          expiresAt: new Date(finishedAt.getTime() + keepHours * 3_600_000),
        })
        .where(mine);
    } catch (error) {
      if (error instanceof ApplicationError) {
        await fail(error.code === "SALES_REPORT_TOO_LARGE" ? "too_large" : "error");
        return true;
      }
      if (job.attempts >= maxAttempts) await fail("error");
      else await db.update(exports).set({ status: "queued" }).where(mine);
      throw error;
    }
    return true;
  }

  async function expire(now = new Date()) {
    const rows = await db
      .update(exports)
      .set({ status: "expired", dataEnc: null })
      .where(
        inArray(
          exports.id,
          db
            .select({ id: exports.id })
            .from(exports)
            .where(and(eq(exports.status, "ready"), lt(exports.expiresAt, now)))
            .limit(100),
        ),
      )
      .returning({ id: exports.id });
    return rows.length;
  }

  return { request, list, file, processNext, expire };
}
export type ReportExports = ReturnType<typeof createReportExports>;
