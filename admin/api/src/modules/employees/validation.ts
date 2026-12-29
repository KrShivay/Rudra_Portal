export const VALID_ZONES = ["North", "South", "East", "West", "Central"] as const;
export type SalesZone = (typeof VALID_ZONES)[number];

/** The admin form and the CSV import share these. */
export const EMPLOYEE_MAX_LENGTHS = {
  employeeCode: 64,
  fullName: 120,
  email: 254,
  state: 80,
  workAddress: 300,
  workCity: 80,
  district: 80,
  territory: 80,
} as const;

const MOBILE_RE = /^[6-9][0-9]{9}$/;
const PINCODE_RE = /^[0-9]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ZONE_SET = new Set<string>(VALID_ZONES);

export interface EmployeeValidationLevel {
  id: string;
  label: string;
  rank: number;
  requiresZone: boolean;
  requiresState: boolean;
  status: "active" | "retired";
}

export interface EmployeeValidationRole {
  id: string;
  portal: string;
  status: "active" | "disabled";
}

export interface ExistingEmployeeRecord {
  id: string;
  employeeCode: string;
  mobile: string;
  email: string;
  levelId: string;
  managerId: string | null;
  status: "active" | "inactive";
}

export interface EmployeeCandidateRow {
  row: number;
  mode: "create" | "edit";
  id?: string;
  employeeCode: string;
  fullName: string;
  mobile: string;
  email: string;
  levelId: string;
  roleId: string;
  managerId: string | null;
  zone: string | null;
  state: string | null;
  dateOfJoining: string;
  workAddress: string;
  workCity: string;
  workPincode: string;
  district: string | null;
  territory: string | null;
  alternateMobile: string | null;
  status: "active" | "inactive";
}

export interface RowFieldErrors {
  row: number;
  fieldErrors: Record<string, string>;
}

export function isValidCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
}

function setErr(errors: Record<string, string>, field: string, code: string) {
  if (!errors[field]) errors[field] = code;
}

/**
 * Pure, shared validation function for employee records (used by SALES-2 admin API and SALES-3 CSV import).
 * Validates all rules from docs/SALES.md §15 and returns errors grouped by row and field.
 */
export function validateEmployeeRows(input: {
  rows: readonly EmployeeCandidateRow[];
  existingEmployees: readonly ExistingEmployeeRecord[];
  levels: readonly EmployeeValidationLevel[];
  roles: readonly EmployeeValidationRole[];
}): { valid: boolean; rowErrors: RowFieldErrors[] } {
  const levelById = new Map(input.levels.map((l) => [l.id, l]));
  const roleById = new Map(input.roles.map((r) => [r.id, r]));

  const activeLevels = input.levels.filter((l) => l.status === "active");
  const topRank = activeLevels.length ? Math.min(...activeLevels.map((l) => l.rank)) : 1;

  // Build merged state for cross-row and hierarchy checks.
  const mergedById = new Map<string, ExistingEmployeeRecord>();
  for (const emp of input.existingEmployees) {
    mergedById.set(emp.id, { ...emp });
  }
  const syntheticIds = new Map<number, string>();
  for (const candidate of input.rows) {
    const id = candidate.id ?? `pending:${candidate.row}:${candidate.employeeCode.toLowerCase()}`;
    syntheticIds.set(candidate.row, id);
    mergedById.set(id, {
      id,
      employeeCode: candidate.employeeCode.trim(),
      mobile: candidate.mobile.trim(),
      email: candidate.email.trim().toLowerCase(),
      levelId: candidate.levelId,
      managerId: candidate.managerId,
      status: candidate.status,
    });
  }

  // Track uniqueness across existing (excluding rows being edited) + batch rows.
  const editedIds = new Set(input.rows.filter((r) => r.id).map((r) => r.id!));
  const codeOwners = new Map<string, string>();
  const activeMobileOwners = new Map<string, string>();
  const emailOwners = new Map<string, string>();
  const activeTopOwners = new Set<string>();

  for (const emp of input.existingEmployees) {
    if (editedIds.has(emp.id)) continue;
    codeOwners.set(emp.employeeCode.trim().toLowerCase(), emp.id);
    emailOwners.set(emp.email.trim().toLowerCase(), emp.id);
    if (emp.status === "active") {
      activeMobileOwners.set(emp.mobile.trim(), emp.id);
      if (emp.managerId === null) activeTopOwners.add(emp.id);
    }
  }

  // Count batch duplicates too.
  const batchCodeCount = new Map<string, number>();
  const batchActiveMobileCount = new Map<string, number>();
  const batchEmailCount = new Map<string, number>();
  let batchActiveTopCount = 0;

  for (const candidate of input.rows) {
    const code = candidate.employeeCode.trim().toLowerCase();
    const mobile = candidate.mobile.trim();
    const email = candidate.email.trim().toLowerCase();
    if (code) batchCodeCount.set(code, (batchCodeCount.get(code) ?? 0) + 1);
    if (email) batchEmailCount.set(email, (batchEmailCount.get(email) ?? 0) + 1);
    if (candidate.status === "active") {
      if (mobile) batchActiveMobileCount.set(mobile, (batchActiveMobileCount.get(mobile) ?? 0) + 1);
      if (candidate.managerId === null) batchActiveTopCount += 1;
    }
  }

  // Precompute cycle reachability in O(V) across mergedById (0/unset=unvisited, 1=visiting, 2=safe, 3=cycle).
  const cycleState = new Map<string, 1 | 2 | 3>();
  const hasCycle = (startId: string): boolean => {
    const known = cycleState.get(startId);
    if (known !== undefined) return known === 3;
    const path: string[] = [];
    let curr: string | null = startId;
    let outcome: 2 | 3 = 2;
    while (curr !== null) {
      const state = cycleState.get(curr);
      if (state === 1 || state === 3) {
        outcome = 3;
        break;
      }
      if (state === 2) {
        outcome = 2;
        break;
      }
      const node = mergedById.get(curr);
      if (!node) {
        outcome = 2;
        break;
      }
      cycleState.set(curr, 1);
      path.push(curr);
      curr = node.managerId;
    }
    for (const nodeId of path) {
      cycleState.set(nodeId, outcome);
    }
    return outcome === 3;
  };

  let activeDirectReportsByManagerId: Map<string, ExistingEmployeeRecord[]> | null = null;
  if (input.rows.some((r) => r.mode === "edit" && r.id)) {
    activeDirectReportsByManagerId = new Map();
    for (const other of mergedById.values()) {
      if (other.status !== "active" || !other.managerId) continue;
      let list = activeDirectReportsByManagerId.get(other.managerId);
      if (!list) {
        list = [];
        activeDirectReportsByManagerId.set(other.managerId, list);
      }
      list.push(other);
    }
  }

  const rowErrors: RowFieldErrors[] = [];

  for (const candidate of input.rows) {
    const fieldErrors: Record<string, string> = {};
    const selfId = syntheticIds.get(candidate.row)!;

    const code = candidate.employeeCode.trim();
    const fullName = candidate.fullName.trim();
    const mobile = candidate.mobile.trim();
    const email = candidate.email.trim().toLowerCase();
    const workAddress = candidate.workAddress.trim();
    const workCity = candidate.workCity.trim();
    const workPincode = candidate.workPincode.trim();
    const zone = candidate.zone?.trim() || null;
    const state = candidate.state?.trim() || null;
    const altMobile = candidate.alternateMobile?.trim() || null;

    // 1. Mandatory fields
    if (!code) setErr(fieldErrors, "employeeCode", "FIELD_REQUIRED");
    if (!fullName) setErr(fieldErrors, "fullName", "FIELD_REQUIRED");
    if (!mobile) setErr(fieldErrors, "mobile", "FIELD_REQUIRED");
    if (!email) setErr(fieldErrors, "email", "FIELD_REQUIRED");
    if (!candidate.levelId) setErr(fieldErrors, "levelId", "FIELD_REQUIRED");
    if (!candidate.roleId) setErr(fieldErrors, "roleId", "FIELD_REQUIRED");
    if (!candidate.dateOfJoining) setErr(fieldErrors, "dateOfJoining", "FIELD_REQUIRED");
    if (!workAddress) setErr(fieldErrors, "workAddress", "FIELD_REQUIRED");
    if (!workCity) setErr(fieldErrors, "workCity", "FIELD_REQUIRED");
    if (!workPincode) setErr(fieldErrors, "workPincode", "FIELD_REQUIRED");

    // 2. Formats and the lengths the form allows
    for (const [field, max] of Object.entries(EMPLOYEE_MAX_LENGTHS)) {
      const value = candidate[field as keyof typeof EMPLOYEE_MAX_LENGTHS];
      if (value && value.trim().length > max) setErr(fieldErrors, field, "FIELD_TOO_LONG");
    }
    if (mobile && !MOBILE_RE.test(mobile)) {
      setErr(fieldErrors, "mobile", "FIELD_INVALID_MOBILE");
    }
    if (altMobile && !MOBILE_RE.test(altMobile)) {
      setErr(fieldErrors, "alternateMobile", "FIELD_INVALID_MOBILE");
    }
    if (workPincode && !PINCODE_RE.test(workPincode)) {
      setErr(fieldErrors, "workPincode", "FIELD_INVALID_PINCODE");
    }
    if (email && (email.length > 254 || !EMAIL_RE.test(email))) {
      setErr(fieldErrors, "email", "FIELD_INVALID_EMAIL");
    }
    if (candidate.dateOfJoining && !isValidCalendarDate(candidate.dateOfJoining)) {
      setErr(fieldErrors, "dateOfJoining", "FIELD_INVALID_DATE");
    }
    if (zone && !ZONE_SET.has(zone)) {
      setErr(fieldErrors, "zone", "FIELD_INVALID_ZONE");
    }

    // 3. Uniqueness
    if (code) {
      const lowerCode = code.toLowerCase();
      if (codeOwners.has(lowerCode) || (batchCodeCount.get(lowerCode) ?? 0) > 1) {
        setErr(fieldErrors, "employeeCode", "FIELD_EMPLOYEE_CODE_EXISTS");
      }
    }
    if (candidate.status === "active" && mobile) {
      if (activeMobileOwners.has(mobile) || (batchActiveMobileCount.get(mobile) ?? 0) > 1) {
        setErr(fieldErrors, "mobile", "FIELD_MOBILE_EXISTS");
      }
    }
    if (email) {
      if (emailOwners.has(email) || (batchEmailCount.get(email) ?? 0) > 1) {
        setErr(fieldErrors, "email", "FIELD_EMAIL_EXISTS");
      }
    }

    // 4. Level & Role
    const level = candidate.levelId ? levelById.get(candidate.levelId) : undefined;
    if (candidate.levelId && (!level || level.status !== "active")) {
      setErr(fieldErrors, "levelId", "FIELD_LEVEL_INVALID");
    }

    const role = candidate.roleId ? roleById.get(candidate.roleId) : undefined;
    if (candidate.roleId && (!role || role.portal !== "sales" || role.status !== "active")) {
      setErr(fieldErrors, "roleId", "FIELD_ROLE_INVALID");
    }

    // 5. Zone and State by level flags
    if (level && level.status === "active") {
      if (level.requiresZone && !zone) {
        setErr(fieldErrors, "zone", "FIELD_ZONE_REQUIRED");
      }
      if (level.requiresState && !state) {
        setErr(fieldErrors, "state", "FIELD_STATE_REQUIRED");
      }

      const isTopLevel = level.rank === topRank;
      if (isTopLevel) {
        if (candidate.managerId !== null) {
          setErr(fieldErrors, "managerId", "FIELD_MANAGER_FORBIDDEN_AT_TOP");
        }
        if (
          candidate.status === "active" &&
          (activeTopOwners.size > 0 || batchActiveTopCount > 1)
        ) {
          setErr(fieldErrors, "managerId", "FIELD_TOP_EMPLOYEE_EXISTS");
        }
      } else {
        if (candidate.managerId === null) {
          setErr(fieldErrors, "managerId", "FIELD_MANAGER_REQUIRED");
        }
      }
    }

    // 6. Manager checks (active, higher level, no self, no loop)
    if (candidate.managerId !== null) {
      if (candidate.managerId === selfId || hasCycle(selfId)) {
        setErr(fieldErrors, "managerId", "FIELD_HIERARCHY_LOOP");
      } else {
        const manager = mergedById.get(candidate.managerId);
        if (!manager || manager.status !== "active") {
          setErr(fieldErrors, "managerId", "FIELD_MANAGER_INVALID");
        } else if (level && level.status === "active") {
          const managerLevel = levelById.get(manager.levelId);
          if (
            !managerLevel ||
            managerLevel.status !== "active" ||
            managerLevel.rank >= level.rank
          ) {
            setErr(fieldErrors, "managerId", "FIELD_MANAGER_LEVEL_INVALID");
          }
        }
      }
    }

    // 7. On edit, level change must remain above every active direct report
    if (
      candidate.mode === "edit" &&
      candidate.id &&
      level &&
      level.status === "active" &&
      activeDirectReportsByManagerId
    ) {
      const reports = activeDirectReportsByManagerId.get(selfId) ?? [];
      for (const other of reports) {
        if (other.id === selfId) continue;
        const reportLevel = levelById.get(other.levelId);
        if (reportLevel && reportLevel.rank <= level.rank) {
          setErr(fieldErrors, "levelId", "FIELD_LEVEL_BELOW_REPORT");
          break;
        }
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      rowErrors.push({ row: candidate.row, fieldErrors });
    }
  }

  return { valid: rowErrors.length === 0, rowErrors };
}

export function validateSingleEmployee(input: {
  candidate: EmployeeCandidateRow;
  existingEmployees: readonly ExistingEmployeeRecord[];
  levels: readonly EmployeeValidationLevel[];
  roles: readonly EmployeeValidationRole[];
}): Record<string, string> | null {
  const result = validateEmployeeRows({
    rows: [input.candidate],
    existingEmployees: input.existingEmployees,
    levels: input.levels,
    roles: input.roles,
  });
  return result.valid ? null : result.rowErrors[0]!.fieldErrors;
}
