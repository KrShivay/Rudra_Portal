import type { z } from "zod";

export type ReportLabel = { en: string; hi: string };
export type ReportCellType = "text" | "number" | "money" | "date" | "datetime";
export type ReportFilterKind = "select" | "lookup" | "text" | "number";
export type ReportFilterValue = { values?: string[]; text?: string; min?: number; max?: number };
export type ReportConfig = {
  dataset: string;
  levels: {
    columns: { column: string; aggregate?: string; label?: ReportLabel }[];
    sort: { index: number; direction: "asc" | "desc" }[];
  }[];
  fixedFilters: { column: string; value: ReportFilterValue }[];
  filters: { column: string; required: boolean }[];
  date: {
    column: string;
    mode: "range" | "month";
    required: boolean;
    maxDays: number;
    start: "today" | "last_7_days" | "this_month" | null;
  } | null;
  output: { table: boolean; download: boolean; background: boolean };
};
export type ReportDate = { from?: string; to?: string; month?: string };
export type ReportInput = {
  filters?: Record<string, ReportFilterValue>;
  date?: ReportDate;
  /** The `key` of each opened row, outermost first. */
  path?: string[];
};
/** `visibleEmployeeIds` is the server's own SQL subquery; it is passed on as a bound part. */
export type ReportScope = { visibleEmployeeIds: unknown; salesClientId: string };
export type ReportSql = { strings: string[]; values: unknown[] };
export type ReportLists = Record<string, Record<string, ReportLabel>>;
export type ReportView = {
  levels: { columns: { label: string; type: ReportCellType }[] }[];
  filters: {
    key: string;
    label: string;
    kind: ReportFilterKind;
    valueType: ReportCellType;
    required: boolean;
    options: { value: string; label: string }[];
  }[];
  date: {
    label: string;
    mode: "range" | "month";
    required: boolean;
    maxDays: number;
    start: ReportDate | null;
  } | null;
  output: ReportConfig["output"];
};

export const REPORT_DATASETS: Record<
  string,
  { label: ReportLabel; permission: string; columns: Record<string, { list?: string }> }
>;
export const reportConfigSchema: z.ZodType<ReportConfig>;
export const reportFilterValueSchema: z.ZodType<ReportFilterValue>;
export function describeDatasets(): {
  key: string;
  label: ReportLabel;
  permission: string;
  columns: {
    key: string;
    label: ReportLabel;
    type: ReportCellType;
    plain: boolean;
    aggregates: string[];
    filter: ReportFilterKind | null;
  }[];
}[];
export function reportLists(config: ReportConfig): string[];
export function reportDateDefault(date: ReportConfig["date"], today: string): ReportDate | null;
export class ReportInputError extends Error {
  constructor(field: string, problem: string);
  field: string;
  problem: string;
}
export function compileReport(
  config: ReportConfig,
  input: ReportInput,
  scope: ReportScope,
  page: { limit: number; offset: number },
): ReportSql;
export function compileLookup(
  config: ReportConfig,
  name: string,
  search: string | undefined,
  scope: ReportScope,
  limit?: number,
): ReportSql;
export function describeReport(
  config: ReportConfig,
  language: string,
  lists: ReportLists,
  today: string,
): ReportView;
export function reportRows(
  config: ReportConfig,
  depth: number,
  rows: Record<string, unknown>[],
  language: string,
  lists: ReportLists,
): { cells: (string | null)[]; key: string | null }[];
