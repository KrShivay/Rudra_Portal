import { describe, expect, it } from "vitest";
import {
  validateEmployeeRows,
  type EmployeeCandidateRow,
  type EmployeeValidationLevel,
  type EmployeeValidationRole,
  type ExistingEmployeeRecord,
} from "../src/modules/employees/validation.js";

const levels: EmployeeValidationLevel[] = [
  {
    id: "lvl-1",
    label: "National Sales Head",
    rank: 1,
    requiresZone: false,
    requiresState: false,
    status: "active",
  },
  {
    id: "lvl-2",
    label: "Zonal Head",
    rank: 2,
    requiresZone: true,
    requiresState: false,
    status: "active",
  },
  {
    id: "lvl-3",
    label: "State Head",
    rank: 3,
    requiresZone: true,
    requiresState: true,
    status: "active",
  },
  {
    id: "lvl-ret",
    label: "Retired Level",
    rank: 4,
    requiresZone: true,
    requiresState: false,
    status: "retired",
  },
];

const roles: EmployeeValidationRole[] = [
  { id: "role-sales", portal: "sales", status: "active" },
  { id: "role-sales-dis", portal: "sales", status: "disabled" },
  { id: "role-admin", portal: "admin", status: "active" },
];

const topExisting: ExistingEmployeeRecord = {
  id: "emp-top",
  employeeCode: "EMP001",
  mobile: "9876543210",
  email: "top@example.com",
  levelId: "lvl-1",
  managerId: null,
  status: "active",
};

function baseRow(overrides: Partial<EmployeeCandidateRow> = {}): EmployeeCandidateRow {
  return {
    row: 1,
    mode: "create",
    employeeCode: "EMP002",
    fullName: "Zonal Lead",
    mobile: "9876543211",
    email: "zonal@example.com",
    levelId: "lvl-2",
    roleId: "role-sales",
    managerId: "emp-top",
    zone: "North",
    state: null,
    dateOfJoining: "2026-01-15",
    workAddress: "123 MG Road",
    workCity: "Delhi",
    workPincode: "110001",
    district: null,
    territory: null,
    alternateMobile: null,
    status: "active",
    ...overrides,
  };
}

describe("validateEmployeeRows (shared SALES-2 / SALES-3 rules)", () => {
  it("accepts a valid employee below an active higher-level manager", () => {
    const res = validateEmployeeRows({
      rows: [baseRow()],
      existingEmployees: [topExisting],
      levels,
      roles,
    });
    expect(res).toEqual({ valid: true, rowErrors: [] });
  });

  it("reports missing mandatory fields and bad formats", () => {
    const res = validateEmployeeRows({
      rows: [
        baseRow({
          employeeCode: " ",
          fullName: "",
          mobile: "123",
          alternateMobile: "bad",
          email: "not-an-email",
          workPincode: "12345",
          dateOfJoining: "2026-02-30",
          workAddress: "",
          workCity: "",
        }),
      ],
      existingEmployees: [topExisting],
      levels,
      roles,
    });
    expect(res.valid).toBe(false);
    expect(res.rowErrors[0]?.fieldErrors).toMatchObject({
      employeeCode: "FIELD_REQUIRED",
      fullName: "FIELD_REQUIRED",
      mobile: "FIELD_INVALID_MOBILE",
      alternateMobile: "FIELD_INVALID_MOBILE",
      email: "FIELD_INVALID_EMAIL",
      workPincode: "FIELD_INVALID_PINCODE",
      dateOfJoining: "FIELD_INVALID_DATE",
      workAddress: "FIELD_REQUIRED",
      workCity: "FIELD_REQUIRED",
    });
  });

  it("refuses values longer than the form allows", () => {
    const res = validateEmployeeRows({
      rows: [baseRow({ fullName: "A".repeat(121), workAddress: "B".repeat(301) })],
      existingEmployees: [topExisting],
      levels,
      roles,
    });
    expect(res.rowErrors[0]?.fieldErrors).toEqual({
      fullName: "FIELD_TOO_LONG",
      workAddress: "FIELD_TOO_LONG",
    });
  });

  it("rejects duplicate code (even inactive), duplicate active mobile, and duplicate email", () => {
    const inactive: ExistingEmployeeRecord = {
      id: "emp-old",
      employeeCode: "EMP099",
      mobile: "9999999999",
      email: "old@example.com",
      levelId: "lvl-2",
      managerId: "emp-top",
      status: "inactive",
    };
    const res = validateEmployeeRows({
      rows: [
        baseRow({
          employeeCode: "emp099",
          mobile: "9876543210",
          email: "OLD@example.com",
        }),
      ],
      existingEmployees: [topExisting, inactive],
      levels,
      roles,
    });
    expect(res.valid).toBe(false);
    expect(res.rowErrors[0]?.fieldErrors).toMatchObject({
      employeeCode: "FIELD_EMPLOYEE_CODE_EXISTS",
      mobile: "FIELD_MOBILE_EXISTS",
      email: "FIELD_EMAIL_EXISTS",
    });

    // Reusing an inactive employee's mobile is allowed
    const reuseMobile = validateEmployeeRows({
      rows: [baseRow({ mobile: "9999999999" })],
      existingEmployees: [topExisting, inactive],
      levels,
      roles,
    });
    expect(reuseMobile.valid).toBe(true);
  });

  it("enforces level, role, zone/state flags, top-level manager, and single active top rules", () => {
    const res = validateEmployeeRows({
      rows: [
        baseRow({
          levelId: "lvl-ret",
          roleId: "role-admin",
        }),
        baseRow({
          row: 2,
          employeeCode: "EMP003",
          mobile: "9876543212",
          email: "state@example.com",
          levelId: "lvl-3",
          roleId: "role-sales-dis",
          zone: null,
          state: null,
          managerId: null,
        }),
        baseRow({
          row: 3,
          employeeCode: "EMP004",
          mobile: "9876543213",
          email: "top2@example.com",
          levelId: "lvl-1",
          managerId: null,
          zone: null,
        }),
      ],
      existingEmployees: [topExisting],
      levels,
      roles,
    });
    expect(res.valid).toBe(false);
    expect(res.rowErrors[0]?.fieldErrors).toMatchObject({
      levelId: "FIELD_LEVEL_INVALID",
      roleId: "FIELD_ROLE_INVALID",
    });
    expect(res.rowErrors[1]?.fieldErrors).toMatchObject({
      roleId: "FIELD_ROLE_INVALID",
      zone: "FIELD_ZONE_REQUIRED",
      state: "FIELD_STATE_REQUIRED",
      managerId: "FIELD_MANAGER_REQUIRED",
    });
    expect(res.rowErrors[2]?.fieldErrors).toMatchObject({
      managerId: "FIELD_TOP_EMPLOYEE_EXISTS",
    });
  });

  it("refuses a manager who is unknown, inactive or not at a higher level, a manager at the top, and an unknown zone", () => {
    const peer: ExistingEmployeeRecord = {
      ...topExisting,
      id: "emp-peer",
      employeeCode: "EMP010",
      mobile: "9876543220",
      email: "peer@example.com",
      levelId: "lvl-2",
      managerId: "emp-top",
    };
    const left: ExistingEmployeeRecord = {
      ...peer,
      id: "emp-left",
      employeeCode: "EMP011",
      mobile: "9876543221",
      email: "left@example.com",
      status: "inactive",
    };
    const errorsFor = (overrides: Partial<EmployeeCandidateRow>) =>
      validateEmployeeRows({
        rows: [baseRow(overrides)],
        existingEmployees: [topExisting, peer, left],
        levels,
        roles,
      }).rowErrors[0]?.fieldErrors;
    expect(errorsFor({ managerId: "emp-nobody" })).toEqual({ managerId: "FIELD_MANAGER_INVALID" });
    expect(errorsFor({ levelId: "lvl-3", state: "Delhi", managerId: "emp-left" })).toEqual({
      managerId: "FIELD_MANAGER_INVALID",
    });
    expect(errorsFor({ managerId: "emp-peer" })).toEqual({
      managerId: "FIELD_MANAGER_LEVEL_INVALID",
    });
    expect(errorsFor({ levelId: "lvl-1", status: "inactive" })).toEqual({
      managerId: "FIELD_MANAGER_FORBIDDEN_AT_TOP",
    });
    expect(errorsFor({ zone: "Centre" })).toEqual({ zone: "FIELD_INVALID_ZONE" });
  });

  it("enforces level change validity both ways (below manager and above direct reports)", () => {
    const zonal: ExistingEmployeeRecord = {
      id: "emp-zonal",
      employeeCode: "EMP002",
      mobile: "9876543211",
      email: "zonal@example.com",
      levelId: "lvl-2",
      managerId: "emp-top",
      status: "active",
    };
    const stateEmp: ExistingEmployeeRecord = {
      id: "emp-state",
      employeeCode: "EMP003",
      mobile: "9876543212",
      email: "state@example.com",
      levelId: "lvl-3",
      managerId: "emp-zonal",
      status: "active",
    };
    const res = validateEmployeeRows({
      rows: [
        baseRow({
          mode: "edit",
          id: "emp-zonal",
          levelId: "lvl-3",
          state: "Delhi",
        }),
      ],
      existingEmployees: [topExisting, zonal, stateEmp],
      levels,
      roles,
    });
    expect(res.valid).toBe(false);
    expect(res.rowErrors[0]?.fieldErrors).toMatchObject({
      levelId: "FIELD_LEVEL_BELOW_REPORT",
    });
  });

  it("validates 2,000 rows in linear time and catches deep loops", () => {
    const deepLevels: EmployeeValidationLevel[] = Array.from({ length: 20 }, (_, i) => ({
      id: `lvl-${i + 1}`,
      label: `Level ${i + 1}`,
      rank: i + 1,
      requiresZone: i > 0,
      requiresState: false,
      status: "active",
    }));

    const rows: EmployeeCandidateRow[] = [];
    for (let i = 0; i < 2000; i++) {
      const code = `E${String(i + 1).padStart(4, "0")}`;
      const prevCode = `E${String(i).padStart(4, "0")}`;
      const levelIndex = Math.min(i, 19);
      rows.push(
        baseRow({
          row: i + 1,
          employeeCode: code,
          mobile: `9${String(100000000 + i)}`,
          email: `emp${i + 1}@example.com`,
          levelId: `lvl-${levelIndex + 1}`,
          managerId: i === 0 ? "emp-top" : `pending:${i}:${prevCode.toLowerCase()}`,
          zone: levelIndex > 0 ? "North" : null,
        }),
      );
    }
    // Create a loop at the top of the 2,000-row chain (row 1 -> row 2 -> row 1)
    rows[0]!.managerId = "pending:2:e0002";
    rows[0]!.levelId = "lvl-2";
    rows[0]!.zone = "North";

    const startedAt = performance.now();
    const res = validateEmployeeRows({
      rows,
      existingEmployees: [topExisting],
      levels: deepLevels,
      roles,
    });
    const elapsedMs = performance.now() - startedAt;

    expect(res.valid).toBe(false);
    expect(res.rowErrors.length).toBeGreaterThan(0);
    expect(res.rowErrors[0]?.fieldErrors.managerId).toBe("FIELD_HIERARCHY_LOOP");
    expect(elapsedMs).toBeLessThan(1000);
  });
});
