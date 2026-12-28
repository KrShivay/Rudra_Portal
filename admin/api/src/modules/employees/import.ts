import { createHash } from "node:crypto";
import { parseCsv } from "@rd/server-kit/csv";
import { ApplicationError } from "../../platform/errors.js";
import {
  VALID_ZONES,
  validateEmployeeRows,
  type EmployeeCandidateRow,
  type EmployeeValidationLevel,
  type EmployeeValidationRole,
  type ExistingEmployeeRecord,
  type SalesZone,
} from "./validation.js";

const EMPLOYEE_IMPORT_MAX_ROWS = 5_000;
export const EMPLOYEE_IMPORT_BODY_LIMIT = 4 * 1024 * 1024;
const EMPLOYEE_IMPORT_MAX_ERRORS = 500;

export const EMPLOYEE_IMPORT_HEADERS = [
  "employee_id",
  "full_name",
  "mobile",
  "email",
  "designation",
  "role",
  "manager_employee_id",
  "zone",
  "state",
  "date_of_joining",
  "work_address",
  "work_city",
  "work_pincode",
  "district",
  "territory",
  "alternate_mobile",
  "tail_mapped_employee_ids",
] as const;

const HEADER_SET = new Set<string>(EMPLOYEE_IMPORT_HEADERS);
const ZONE_BY_LOWER = new Map<string, SalesZone>(VALID_ZONES.map((z) => [z.toLowerCase(), z]));

const FIELD_TO_CSV_COLUMN: Record<string, string> = {
  employeeCode: "employee_id",
  fullName: "full_name",
  mobile: "mobile",
  email: "email",
  levelId: "designation",
  roleId: "role",
  managerId: "manager_employee_id",
  zone: "zone",
  state: "state",
  dateOfJoining: "date_of_joining",
  workAddress: "work_address",
  workCity: "work_city",
  workPincode: "work_pincode",
  district: "district",
  territory: "territory",
  alternateMobile: "alternate_mobile",
};

export interface ImportRoleRecord extends EmployeeValidationRole {
  name: string;
}

interface ImportCsvError {
  row: number;
  column: string;
  code: string;
}

export interface ResolvedImportRow {
  row: number;
  syntheticId: string;
  employeeCode: string;
  fullName: string;
  mobile: string;
  email: string;
  levelId: string;
  roleId: string;
  /** Real DB UUID if manager is in DB, syntheticId if manager is in this file, or null. */
  managerId: string | null;
  managerInFile: boolean;
  zone: SalesZone | null;
  state: string | null;
  dateOfJoining: string;
  workAddress: string;
  workCity: string;
  workPincode: string;
  district: string | null;
  territory: string | null;
  alternateMobile: string | null;
  /** Target IDs (real DB UUID or syntheticId from this file). */
  tailTargetIds: string[];
}

export interface EmployeeImportPreviewResult {
  digest: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  tailMappingCount: number;
  valid: boolean;
  totalErrors: number;
  errorsTruncated: boolean;
  errors: ImportCsvError[];
  resolvedRows: ResolvedImportRow[];
}

export function sha256Digest(csv: string): string {
  return createHash("sha256").update(csv, "utf8").digest("hex");
}

const isBlank = (row: readonly string[]) => row.every((value) => !value);

function validateHeaders(headers: readonly string[]): void {
  if (headers.length === 0) {
    throw new ApplicationError(422, "VALIDATION_ERROR", "CSV header row is empty", ["csv"], {
      reason: "EMPLOYEES_IMPORT_HEADER_EMPTY",
      fieldErrors: { csv: "FIELD_INVALID_CSV_HEADERS" },
    });
  }

  const seen = new Set<string>();
  const repeated: string[] = [];
  // Positions, not text: a file without a header row has personal data in its first row.
  const unknown: number[] = [];

  for (const [index, raw] of headers.entries()) {
    if (!HEADER_SET.has(raw)) unknown.push(index + 1);
    else if (!seen.has(raw)) seen.add(raw);
    else if (!repeated.includes(raw)) repeated.push(raw);
  }

  const missing = EMPLOYEE_IMPORT_HEADERS.filter((h) => !seen.has(h));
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
        reason: "EMPLOYEES_IMPORT_INVALID_HEADERS",
        fieldErrors: { csv: "FIELD_INVALID_CSV_HEADERS" },
      },
    );
  }
}

export function parseAndValidateEmployeeCsv(input: {
  csv: string;
  existingEmployees: readonly ExistingEmployeeRecord[];
  levels: readonly EmployeeValidationLevel[];
  roles: readonly ImportRoleRecord[];
}): EmployeeImportPreviewResult {
  const digest = sha256Digest(input.csv);
  const parsed = parseCsv(input.csv);
  if (!parsed.ok) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `Invalid CSV quoting on row ${parsed.errorRow}`,
      ["csv"],
      {
        reason: "EMPLOYEES_IMPORT_MALFORMED_CSV",
        fieldErrors: { csv: "FIELD_INVALID_CSV" },
      },
    );
  }

  if (parsed.rows.every(isBlank)) {
    throw new ApplicationError(422, "VALIDATION_ERROR", "CSV file is empty", ["csv"], {
      reason: "EMPLOYEES_IMPORT_EMPTY_FILE",
      fieldErrors: { csv: "FIELD_INVALID_CSV" },
    });
  }

  const headers = parsed.rows[0]!;
  validateHeaders(headers);

  // Spreadsheets add empty rows; skip them but keep the numbers of the others.
  const dataRows = parsed.rows
    .map((values, index) => ({ values, rowNum: index + 1 }))
    .slice(1)
    .filter(({ values }) => !isBlank(values));
  if (dataRows.length === 0) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "CSV file contains no employee rows",
      ["csv"],
      {
        reason: "EMPLOYEES_IMPORT_NO_ROWS",
        fieldErrors: { csv: "FIELD_NO_ROWS" },
      },
    );
  }

  if (dataRows.length > EMPLOYEE_IMPORT_MAX_ROWS) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `CSV file exceeds the maximum of ${EMPLOYEE_IMPORT_MAX_ROWS} rows`,
      ["csv"],
      {
        reason: "EMPLOYEES_IMPORT_TOO_MANY_ROWS",
        fieldErrors: { csv: "FIELD_TOO_MANY_ROWS" },
      },
    );
  }

  const colIndex = new Map<string, number>();
  headers.forEach((h, idx) => colIndex.set(h, idx));
  const cell = (row: readonly string[], name: (typeof EMPLOYEE_IMPORT_HEADERS)[number]) =>
    row[colIndex.get(name)!] ?? "";

  const activeLevelByLabelLower = new Map<string, EmployeeValidationLevel>();
  for (const level of input.levels) {
    if (level.status === "active") {
      activeLevelByLabelLower.set(level.label.trim().toLowerCase(), level);
    }
  }

  const activeSalesRoleByNameLower = new Map<string, ImportRoleRecord>();
  for (const role of input.roles) {
    if (role.portal === "sales" && role.status === "active") {
      activeSalesRoleByNameLower.set(role.name.trim().toLowerCase(), role);
    }
  }

  const existingByCodeLower = new Map<string, ExistingEmployeeRecord>();
  for (const emp of input.existingEmployees) {
    existingByCodeLower.set(emp.employeeCode.trim().toLowerCase(), emp);
  }

  // First pass: index file employees by code (first occurrence wins for manager/tail lookup).
  const fileSyntheticByCodeLower = new Map<string, string>();
  const rowColumnErrors = new Map<number, Map<string, string>>();
  const addRowError = (rowNum: number, column: string, code: string) => {
    let cols = rowColumnErrors.get(rowNum);
    if (!cols) {
      cols = new Map();
      rowColumnErrors.set(rowNum, cols);
    }
    if (!cols.has(column)) cols.set(column, code);
  };

  interface RawParsedRow {
    rowNum: number;
    syntheticId: string;
    employeeCode: string;
    fullName: string;
    mobile: string;
    email: string;
    designation: string;
    role: string;
    managerCode: string;
    zoneRaw: string;
    state: string | null;
    dateOfJoining: string;
    workAddress: string;
    workCity: string;
    workPincode: string;
    district: string | null;
    territory: string | null;
    alternateMobile: string | null;
    tailCodesRaw: string;
  }

  const validShapeRows: RawParsedRow[] = [];

  for (const { values, rowNum } of dataRows) {
    if (values.length !== headers.length) {
      addRowError(rowNum, "row", "FIELD_ROW_COLUMN_COUNT");
      continue;
    }

    const employeeCode = cell(values, "employee_id").trim();
    const syntheticId = `pending:${rowNum}:${employeeCode.toLowerCase()}`;
    if (employeeCode) {
      const lower = employeeCode.toLowerCase();
      if (!fileSyntheticByCodeLower.has(lower)) {
        fileSyntheticByCodeLower.set(lower, syntheticId);
      }
    }

    validShapeRows.push({
      rowNum,
      syntheticId,
      employeeCode,
      fullName: cell(values, "full_name").trim(),
      mobile: cell(values, "mobile").trim(),
      email: cell(values, "email").trim().toLowerCase(),
      designation: cell(values, "designation").trim(),
      role: cell(values, "role").trim(),
      managerCode: cell(values, "manager_employee_id").trim(),
      zoneRaw: cell(values, "zone").trim(),
      state: cell(values, "state").trim() || null,
      dateOfJoining: cell(values, "date_of_joining").trim(),
      workAddress: cell(values, "work_address").trim(),
      workCity: cell(values, "work_city").trim(),
      workPincode: cell(values, "work_pincode").trim(),
      district: cell(values, "district").trim() || null,
      territory: cell(values, "territory").trim() || null,
      alternateMobile: cell(values, "alternate_mobile").trim() || null,
      tailCodesRaw: cell(values, "tail_mapped_employee_ids").trim(),
    });
  }

  const candidates: EmployeeCandidateRow[] = [];
  const unresolvedManagerRows = new Set<number>();
  const resolvedRows: ResolvedImportRow[] = [];

  for (const raw of validShapeRows) {
    const level = raw.designation
      ? activeLevelByLabelLower.get(raw.designation.toLowerCase())
      : undefined;
    if (raw.designation && !level) {
      addRowError(raw.rowNum, "designation", "FIELD_LEVEL_INVALID");
    }

    const role = raw.role ? activeSalesRoleByNameLower.get(raw.role.toLowerCase()) : undefined;
    if (raw.role && !role) {
      addRowError(raw.rowNum, "role", "FIELD_ROLE_INVALID");
    }

    let managerId: string | null = null;
    let managerInFile = false;
    if (raw.managerCode) {
      const lowerMgr = raw.managerCode.toLowerCase();
      const dbMgr = existingByCodeLower.get(lowerMgr);
      if (dbMgr) {
        managerId = dbMgr.id;
      } else {
        const fileMgrId = fileSyntheticByCodeLower.get(lowerMgr);
        if (fileMgrId) {
          managerId = fileMgrId;
          managerInFile = true;
        } else {
          unresolvedManagerRows.add(raw.rowNum);
          addRowError(raw.rowNum, "manager_employee_id", "FIELD_MANAGER_INVALID");
        }
      }
    }

    const normalizedZone = raw.zoneRaw
      ? (ZONE_BY_LOWER.get(raw.zoneRaw.toLowerCase()) ?? raw.zoneRaw)
      : null;

    candidates.push({
      row: raw.rowNum,
      mode: "create",
      employeeCode: raw.employeeCode,
      fullName: raw.fullName,
      mobile: raw.mobile,
      email: raw.email,
      levelId: level?.id ?? "",
      roleId: role?.id ?? "",
      managerId,
      zone: normalizedZone,
      state: raw.state,
      dateOfJoining: raw.dateOfJoining,
      workAddress: raw.workAddress,
      workCity: raw.workCity,
      workPincode: raw.workPincode,
      district: raw.district,
      territory: raw.territory,
      alternateMobile: raw.alternateMobile,
      status: "active",
    });

    resolvedRows.push({
      row: raw.rowNum,
      syntheticId: raw.syntheticId,
      employeeCode: raw.employeeCode,
      fullName: raw.fullName,
      mobile: raw.mobile,
      email: raw.email,
      levelId: level?.id ?? "",
      roleId: role?.id ?? "",
      managerId,
      managerInFile,
      zone: ZONE_BY_LOWER.get(raw.zoneRaw.toLowerCase()) ?? null,
      state: raw.state,
      dateOfJoining: raw.dateOfJoining,
      workAddress: raw.workAddress,
      workCity: raw.workCity,
      workPincode: raw.workPincode,
      district: raw.district,
      territory: raw.territory,
      alternateMobile: raw.alternateMobile,
      tailTargetIds: [],
    });
  }

  const validation = validateEmployeeRows({
    rows: candidates,
    existingEmployees: input.existingEmployees,
    levels: input.levels,
    roles: input.roles,
  });

  for (const rowErr of validation.rowErrors) {
    for (const [field, code] of Object.entries(rowErr.fieldErrors)) {
      if (field === "managerId" && unresolvedManagerRows.has(rowErr.row)) continue;
      const csvCol = FIELD_TO_CSV_COLUMN[field] ?? field;
      addRowError(rowErr.row, csvCol, code);
    }
  }

  // Build post-import manager graph + Euler tour for O(1) subtree checks on tail mappings.
  const mergedManagerById = new Map<string, string | null>();
  const childrenByManager = new Map<string, string[]>();
  const roots: string[] = [];

  for (const emp of input.existingEmployees) {
    mergedManagerById.set(emp.id, emp.managerId);
  }
  for (const cand of candidates) {
    const id = `pending:${cand.row}:${cand.employeeCode.toLowerCase()}`;
    mergedManagerById.set(id, cand.managerId);
  }
  for (const [id, mgrId] of mergedManagerById) {
    if (mgrId && mergedManagerById.has(mgrId)) {
      let children = childrenByManager.get(mgrId);
      if (!children) {
        children = [];
        childrenByManager.set(mgrId, children);
      }
      children.push(id);
    } else {
      roots.push(id);
    }
  }

  const tin = new Map<string, number>();
  const tout = new Map<string, number>();
  let timer = 0;
  for (const root of roots) {
    const stack: Array<{ id: string; exit: boolean }> = [{ id: root, exit: false }];
    while (stack.length > 0) {
      const top = stack.pop()!;
      if (top.exit) {
        tout.set(top.id, timer);
        continue;
      }
      if (tin.has(top.id)) continue;
      timer += 1;
      tin.set(top.id, timer);
      stack.push({ id: top.id, exit: true });
      const children = childrenByManager.get(top.id);
      if (children) {
        for (let idx = children.length - 1; idx >= 0; idx--) {
          stack.push({ id: children[idx]!, exit: false });
        }
      }
    }
  }

  const isInSubtree = (viewerId: string, targetId: string): boolean => {
    const vIn = tin.get(viewerId);
    const vOut = tout.get(viewerId);
    const tIn = tin.get(targetId);
    const tOut = tout.get(targetId);
    if (vIn !== undefined && vOut !== undefined && tIn !== undefined && tOut !== undefined) {
      return vIn < tIn && tOut <= vOut;
    }
    // Fallback for nodes involved in a cycle
    const visited = new Set<string>();
    let curr: string | null = mergedManagerById.get(targetId) ?? null;
    while (curr !== null && !visited.has(curr)) {
      if (curr === viewerId) return true;
      visited.add(curr);
      curr = mergedManagerById.get(curr) ?? null;
    }
    return false;
  };

  let tailMappingCount = 0;
  for (let i = 0; i < validShapeRows.length; i++) {
    const raw = validShapeRows[i]!;
    const resolved = resolvedRows[i]!;
    if (!raw.tailCodesRaw) continue;

    const targetCodes = raw.tailCodesRaw
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);

    const seenTargets = new Set<string>();
    for (const targetCode of targetCodes) {
      const lowerTarget = targetCode.toLowerCase();
      const dbTarget = existingByCodeLower.get(lowerTarget);
      let targetId: string | undefined;
      if (dbTarget) {
        if (dbTarget.status !== "active") {
          addRowError(raw.rowNum, "tail_mapped_employee_ids", "FIELD_EMPLOYEE_INVALID");
          continue;
        }
        targetId = dbTarget.id;
      } else {
        targetId = fileSyntheticByCodeLower.get(lowerTarget);
        if (!targetId) {
          addRowError(raw.rowNum, "tail_mapped_employee_ids", "FIELD_EMPLOYEE_INVALID");
          continue;
        }
      }

      if (targetId === raw.syntheticId) {
        addRowError(raw.rowNum, "tail_mapped_employee_ids", "FIELD_TAIL_SELF_FORBIDDEN");
        continue;
      }
      if (seenTargets.has(targetId)) {
        addRowError(raw.rowNum, "tail_mapped_employee_ids", "FIELD_TAIL_DUPLICATE");
        continue;
      }
      seenTargets.add(targetId);

      if (isInSubtree(raw.syntheticId, targetId)) {
        addRowError(raw.rowNum, "tail_mapped_employee_ids", "FIELD_TAIL_ALREADY_IN_SUBTREE");
        continue;
      }

      resolved.tailTargetIds.push(targetId);
      tailMappingCount += 1;
    }
  }

  const allErrors: ImportCsvError[] = [];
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
    tailMappingCount,
    valid: errorRows === 0,
    totalErrors: allErrors.length,
    errorsTruncated: allErrors.length > EMPLOYEE_IMPORT_MAX_ERRORS,
    errors: allErrors.slice(0, EMPLOYEE_IMPORT_MAX_ERRORS),
    resolvedRows,
  };
}
