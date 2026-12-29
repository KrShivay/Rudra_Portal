import { createHash } from "node:crypto";
import { parseCsv } from "@rd/server-kit/csv";
import { ApplicationError } from "../../platform/errors.js";

const OVERDUE_IMPORT_MAX_ROWS = 5_000;
export const OVERDUE_IMPORT_BODY_LIMIT = 4 * 1024 * 1024;
const OVERDUE_IMPORT_MAX_ERRORS = 500;
const OVERDUE_IMPORT_MAX_WARNINGS = 500;
const MAX_PAISE = 99_999_999_999;

export const OVERDUE_IMPORT_HEADERS = [
  "loan_id",
  "customer_name",
  "customer_mobile",
  "customer_type",
  "overdue_amount",
  "dpd",
  "assigned_employee_id",
  "as_of_date",
  "shop_address",
  "pincode",
  "agent_code",
  "shop_name",
  "alternate_mobile",
  "lender",
  "loan_amount",
  "edi",
  "disbursal_date",
  "last_payment_date",
  "latitude",
  "longitude",
] as const;

const HEADER_SET = new Set<string>(OVERDUE_IMPORT_HEADERS);

export interface OverdueEmployeeRef {
  id: string;
  employeeCode: string;
  status: "active" | "inactive";
}

interface OverdueCsvIssue {
  row: number;
  column: string;
  code: string;
}

export interface ParsedOverdueLoanRow {
  row: number;
  loanId: string;
  customerName: string;
  customerMobile: string;
  customerType: "agent" | "merchant";
  overdueAmountPaise: number;
  dpd: number;
  assignedEmployeeId: string;
  asOfDate: string;
  shopAddress: string;
  pincode: string;
  agentCode: string | null;
  agentId: string | null;
  shopName: string | null;
  alternateMobile: string | null;
  lender: string | null;
  loanAmountPaise: number | null;
  ediPaise: number | null;
  disbursalDate: string | null;
  lastPaymentDate: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface OverdueImportParseResult {
  digest: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  valid: boolean;
  asOfDate: string | null;
  totalErrors: number;
  errorsTruncated: boolean;
  errors: OverdueCsvIssue[];
  totalWarnings: number;
  warningsTruncated: boolean;
  warnings: OverdueCsvIssue[];
  rows: ParsedOverdueLoanRow[];
}

export function sha256Digest(csv: string): string {
  return createHash("sha256").update(csv, "utf8").digest("hex");
}

const isBlank = (row: readonly string[]) => row.every((value) => !value);

function validateHeaders(headers: readonly string[]): void {
  if (headers.length === 0) {
    throw new ApplicationError(422, "VALIDATION_ERROR", "CSV header row is empty", ["csv"], {
      reason: "OVERDUE_IMPORT_HEADER_EMPTY",
      fieldErrors: { csv: "FIELD_INVALID_CSV_HEADERS" },
    });
  }

  const seen = new Set<string>();
  const repeated: string[] = [];
  const unknown: number[] = [];

  for (const [index, raw] of headers.entries()) {
    if (!HEADER_SET.has(raw)) unknown.push(index + 1);
    else if (!seen.has(raw)) seen.add(raw);
    else if (!repeated.includes(raw)) repeated.push(raw);
  }

  const missing = OVERDUE_IMPORT_HEADERS.filter((h) => !seen.has(h));
  if (repeated.length || unknown.length || missing.length) {
    const parts: string[] = [];
    if (missing.length) parts.push(`missing: ${missing.join(", ")}`);
    if (unknown.length) parts.push(`unknown: column ${unknown.join(", ")}`);
    if (repeated.length) parts.push(`repeated: ${repeated.join(", ")}`);
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `Invalid CSV headers (${parts.join("; ")})`,
      ["csv"],
      {
        reason: "OVERDUE_IMPORT_INVALID_HEADERS",
        fieldErrors: { csv: "FIELD_INVALID_CSV_HEADERS" },
      },
    );
  }
}

export function parseDecimalRupeesToPaise(raw: string): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const [wholePart, fracPart = ""] = raw.split(".");
  const whole = Number(wholePart);
  const paiseFraction = Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(paiseFraction)) return null;
  const total = whole * 100 + paiseFraction;
  if (!Number.isSafeInteger(total) || total <= 0 || total > MAX_PAISE) return null;
  return total;
}

function isValidCalendarDate(raw: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function istToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function isValidMobile(raw: string): boolean {
  return /^[6-9]\d{9}$/.test(raw);
}

function isValidPincode(raw: string): boolean {
  return /^\d{6}$/.test(raw);
}

function parseWholeNumber(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 0 || num > 2_147_483_647) return null;
  return num;
}

function parseCoordinate(raw: string, min: number, max: number): number | null {
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

export function parseAndValidateOverdueCsv(input: {
  csv: string;
  employees: readonly OverdueEmployeeRef[];
  agentIdByCode: ReadonlyMap<string, string>;
  today?: string;
}): OverdueImportParseResult {
  const digest = sha256Digest(input.csv);
  const today = input.today ?? istToday();
  const parsed = parseCsv(input.csv);
  if (!parsed.ok) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `Invalid CSV quoting on row ${parsed.errorRow}`,
      ["csv"],
      {
        reason: "OVERDUE_IMPORT_MALFORMED_CSV",
        fieldErrors: { csv: "FIELD_INVALID_CSV" },
      },
    );
  }

  if (parsed.rows.every(isBlank)) {
    throw new ApplicationError(422, "VALIDATION_ERROR", "CSV file is empty", ["csv"], {
      reason: "OVERDUE_IMPORT_EMPTY_FILE",
      fieldErrors: { csv: "FIELD_INVALID_CSV" },
    });
  }

  const headers = parsed.rows[0]!;
  validateHeaders(headers);

  const dataRows = parsed.rows
    .map((values, index) => ({ values, rowNum: index + 1 }))
    .slice(1)
    .filter(({ values }) => !isBlank(values));

  if (dataRows.length === 0) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "CSV file contains no overdue loan rows",
      ["csv"],
      {
        reason: "OVERDUE_IMPORT_NO_ROWS",
        fieldErrors: { csv: "FIELD_NO_ROWS" },
      },
    );
  }

  if (dataRows.length > OVERDUE_IMPORT_MAX_ROWS) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `CSV file exceeds the maximum of ${OVERDUE_IMPORT_MAX_ROWS} rows`,
      ["csv"],
      {
        reason: "OVERDUE_IMPORT_TOO_MANY_ROWS",
        fieldErrors: { csv: "FIELD_TOO_MANY_ROWS" },
      },
    );
  }

  const colIndex = new Map<string, number>();
  headers.forEach((h, idx) => colIndex.set(h, idx));
  const cell = (row: readonly string[], name: (typeof OVERDUE_IMPORT_HEADERS)[number]) =>
    (row[colIndex.get(name)!] ?? "").trim();

  const employeeByCodeLower = new Map<string, OverdueEmployeeRef>();
  for (const emp of input.employees) {
    employeeByCodeLower.set(emp.employeeCode.trim().toLowerCase(), emp);
  }

  const rowColumnErrors = new Map<number, Map<string, string>>();
  const addRowError = (rowNum: number, column: string, code: string) => {
    let cols = rowColumnErrors.get(rowNum);
    if (!cols) {
      cols = new Map();
      rowColumnErrors.set(rowNum, cols);
    }
    if (!cols.has(column)) cols.set(column, code);
  };

  const warnings: OverdueCsvIssue[] = [];
  const seenLoanIds = new Set<string>();
  let fileAsOfDate: string | null = null;
  const rows: ParsedOverdueLoanRow[] = [];

  for (const { values, rowNum } of dataRows) {
    if (values.length !== headers.length) {
      addRowError(rowNum, "row", "FIELD_ROW_COLUMN_COUNT");
      continue;
    }

    const loanId = cell(values, "loan_id");
    if (!loanId) {
      addRowError(rowNum, "loan_id", "FIELD_REQUIRED");
    } else if (loanId.length > 64) {
      addRowError(rowNum, "loan_id", "FIELD_TOO_LONG");
    } else {
      const lowerLoanId = loanId.toLowerCase();
      if (seenLoanIds.has(lowerLoanId)) {
        addRowError(rowNum, "loan_id", "FIELD_OVERDUE_DUPLICATE_LOAN_ID");
      } else {
        seenLoanIds.add(lowerLoanId);
      }
    }

    const customerName = cell(values, "customer_name");
    if (!customerName) {
      addRowError(rowNum, "customer_name", "FIELD_REQUIRED");
    } else if (customerName.length > 120) {
      addRowError(rowNum, "customer_name", "FIELD_TOO_LONG");
    }

    const customerMobile = cell(values, "customer_mobile");
    if (!customerMobile) {
      addRowError(rowNum, "customer_mobile", "FIELD_REQUIRED");
    } else if (!isValidMobile(customerMobile)) {
      addRowError(rowNum, "customer_mobile", "FIELD_INVALID_MOBILE");
    }

    const customerTypeRaw = cell(values, "customer_type").toLowerCase();
    let customerType: "agent" | "merchant" = "merchant";
    if (!customerTypeRaw) {
      addRowError(rowNum, "customer_type", "FIELD_REQUIRED");
    } else if (customerTypeRaw !== "agent" && customerTypeRaw !== "merchant") {
      addRowError(rowNum, "customer_type", "FIELD_OVERDUE_CUSTOMER_TYPE_INVALID");
    } else {
      customerType = customerTypeRaw;
    }

    const overdueAmountRaw = cell(values, "overdue_amount");
    const overdueAmountPaise = overdueAmountRaw
      ? parseDecimalRupeesToPaise(overdueAmountRaw)
      : null;
    if (!overdueAmountRaw) {
      addRowError(rowNum, "overdue_amount", "FIELD_REQUIRED");
    } else if (overdueAmountPaise === null) {
      addRowError(rowNum, "overdue_amount", "FIELD_OVERDUE_AMOUNT_INVALID");
    }

    const dpdRaw = cell(values, "dpd");
    const dpd = dpdRaw ? parseWholeNumber(dpdRaw) : null;
    if (!dpdRaw) {
      addRowError(rowNum, "dpd", "FIELD_REQUIRED");
    } else if (dpd === null) {
      addRowError(rowNum, "dpd", "FIELD_OVERDUE_DPD_INVALID");
    }

    const assignedCode = cell(values, "assigned_employee_id");
    let assignedEmployeeId = "";
    if (!assignedCode) {
      addRowError(rowNum, "assigned_employee_id", "FIELD_REQUIRED");
    } else {
      const emp = employeeByCodeLower.get(assignedCode.toLowerCase());
      if (!emp) {
        addRowError(rowNum, "assigned_employee_id", "FIELD_OVERDUE_EMPLOYEE_NOT_FOUND");
      } else if (emp.status !== "active") {
        addRowError(rowNum, "assigned_employee_id", "FIELD_OVERDUE_EMPLOYEE_INACTIVE");
      } else {
        assignedEmployeeId = emp.id;
      }
    }

    const asOfDate = cell(values, "as_of_date");
    if (!asOfDate) {
      addRowError(rowNum, "as_of_date", "FIELD_REQUIRED");
    } else if (!isValidCalendarDate(asOfDate)) {
      addRowError(rowNum, "as_of_date", "FIELD_INVALID_DATE");
    } else if (asOfDate > today) {
      // A mistyped later date would make every following upload "older" and refuse it.
      addRowError(rowNum, "as_of_date", "FIELD_OVERDUE_FUTURE_AS_OF_DATE");
    } else if (fileAsOfDate === null) {
      fileAsOfDate = asOfDate;
    } else if (asOfDate !== fileAsOfDate) {
      addRowError(rowNum, "as_of_date", "FIELD_OVERDUE_MIXED_AS_OF_DATE");
    }

    const shopAddress = cell(values, "shop_address");
    if (!shopAddress) {
      addRowError(rowNum, "shop_address", "FIELD_REQUIRED");
    } else if (shopAddress.length > 500) {
      addRowError(rowNum, "shop_address", "FIELD_TOO_LONG");
    }

    const pincode = cell(values, "pincode");
    if (!pincode) {
      addRowError(rowNum, "pincode", "FIELD_REQUIRED");
    } else if (!isValidPincode(pincode)) {
      addRowError(rowNum, "pincode", "FIELD_INVALID_PINCODE");
    }

    const agentCodeRaw = cell(values, "agent_code");
    let agentCode: string | null = null;
    let agentId: string | null = null;
    if (agentCodeRaw) {
      if (agentCodeRaw.length > 32) {
        addRowError(rowNum, "agent_code", "FIELD_TOO_LONG");
      } else {
        agentCode = agentCodeRaw;
        agentId = input.agentIdByCode.get(agentCodeRaw) ?? null;
        if (!agentId) {
          warnings.push({
            row: rowNum,
            column: "agent_code",
            code: "WARNING_UNKNOWN_AGENT_CODE",
          });
        }
      }
    }

    const shopNameRaw = cell(values, "shop_name");
    if (shopNameRaw.length > 150) {
      addRowError(rowNum, "shop_name", "FIELD_TOO_LONG");
    }

    const alternateMobileRaw = cell(values, "alternate_mobile");
    if (alternateMobileRaw && !isValidMobile(alternateMobileRaw)) {
      addRowError(rowNum, "alternate_mobile", "FIELD_INVALID_MOBILE");
    }

    const lenderRaw = cell(values, "lender");
    if (lenderRaw.length > 150) {
      addRowError(rowNum, "lender", "FIELD_TOO_LONG");
    }

    const loanAmountRaw = cell(values, "loan_amount");
    const loanAmountPaise = loanAmountRaw ? parseDecimalRupeesToPaise(loanAmountRaw) : null;
    if (loanAmountRaw && loanAmountPaise === null) {
      addRowError(rowNum, "loan_amount", "FIELD_OVERDUE_AMOUNT_INVALID");
    }

    const ediRaw = cell(values, "edi");
    const ediPaise = ediRaw ? parseDecimalRupeesToPaise(ediRaw) : null;
    if (ediRaw && ediPaise === null) {
      addRowError(rowNum, "edi", "FIELD_OVERDUE_AMOUNT_INVALID");
    }

    const disbursalDateRaw = cell(values, "disbursal_date");
    if (disbursalDateRaw && !isValidCalendarDate(disbursalDateRaw)) {
      addRowError(rowNum, "disbursal_date", "FIELD_INVALID_DATE");
    }

    const lastPaymentDateRaw = cell(values, "last_payment_date");
    if (lastPaymentDateRaw && !isValidCalendarDate(lastPaymentDateRaw)) {
      addRowError(rowNum, "last_payment_date", "FIELD_INVALID_DATE");
    }

    const latRaw = cell(values, "latitude");
    const lonRaw = cell(values, "longitude");
    let latitude: number | null = null;
    let longitude: number | null = null;
    if (latRaw && !lonRaw) {
      addRowError(rowNum, "longitude", "FIELD_REQUIRED");
    } else if (!latRaw && lonRaw) {
      addRowError(rowNum, "latitude", "FIELD_REQUIRED");
    }
    if (latRaw) {
      latitude = parseCoordinate(latRaw, -90, 90);
      if (latitude === null) {
        addRowError(rowNum, "latitude", "FIELD_OVERDUE_COORDINATE_INVALID");
      }
    }
    if (lonRaw) {
      longitude = parseCoordinate(lonRaw, -180, 180);
      if (longitude === null) {
        addRowError(rowNum, "longitude", "FIELD_OVERDUE_COORDINATE_INVALID");
      }
    }

    if (!rowColumnErrors.has(rowNum)) {
      rows.push({
        row: rowNum,
        loanId,
        customerName,
        customerMobile,
        customerType,
        overdueAmountPaise: overdueAmountPaise!,
        dpd: dpd!,
        assignedEmployeeId,
        asOfDate,
        shopAddress,
        pincode,
        agentCode,
        agentId,
        shopName: shopNameRaw || null,
        alternateMobile: alternateMobileRaw || null,
        lender: lenderRaw || null,
        loanAmountPaise,
        ediPaise,
        disbursalDate: disbursalDateRaw || null,
        lastPaymentDate: lastPaymentDateRaw || null,
        latitude,
        longitude,
      });
    }
  }

  const allErrors: OverdueCsvIssue[] = [];
  const sortedRows = [...rowColumnErrors.keys()].sort((a, b) => a - b);
  for (const rowNum of sortedRows) {
    const cols = rowColumnErrors.get(rowNum)!;
    for (const [column, code] of cols) {
      allErrors.push({ row: rowNum, column, code });
    }
  }

  const errorRows = rowColumnErrors.size;
  const totalRows = dataRows.length;
  const validRows = totalRows - errorRows;

  return {
    digest,
    totalRows,
    validRows,
    errorRows,
    valid: errorRows === 0,
    asOfDate: fileAsOfDate,
    totalErrors: allErrors.length,
    errorsTruncated: allErrors.length > OVERDUE_IMPORT_MAX_ERRORS,
    errors: allErrors.slice(0, OVERDUE_IMPORT_MAX_ERRORS),
    totalWarnings: warnings.length,
    warningsTruncated: warnings.length > OVERDUE_IMPORT_MAX_WARNINGS,
    warnings: warnings.slice(0, OVERDUE_IMPORT_MAX_WARNINGS),
    rows,
  };
}
