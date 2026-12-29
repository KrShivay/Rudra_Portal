import { describe, expect, it } from "vitest";
import { overdueMessages } from "../src/modules/overdue/messages.js";
import {
  OVERDUE_IMPORT_HEADERS,
  parseAndValidateOverdueCsv,
  parseDecimalRupeesToPaise,
  type OverdueEmployeeRef,
} from "../src/modules/overdue/import.js";

const ACTIVE_EMP: OverdueEmployeeRef = {
  id: "00000000-0000-4000-8000-000000000001",
  employeeCode: "EMP001",
  status: "active",
};

const INACTIVE_EMP: OverdueEmployeeRef = {
  id: "00000000-0000-4000-8000-000000000002",
  employeeCode: "EMP002",
  status: "inactive",
};

function csvRow(cells: readonly string[]): string {
  return cells.map((c) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",");
}

function buildCsv(rows: readonly (readonly string[])[]): string {
  return [csvRow(OVERDUE_IMPORT_HEADERS), ...rows.map(csvRow)].join("\n");
}

function validRow(
  overrides: Partial<Record<(typeof OVERDUE_IMPORT_HEADERS)[number], string>> = {},
) {
  const base: Record<(typeof OVERDUE_IMPORT_HEADERS)[number], string> = {
    loan_id: "LN-1001",
    customer_name: "Fictional Borrower",
    customer_mobile: "9876543210",
    customer_type: "merchant",
    overdue_amount: "1250.50",
    dpd: "15",
    assigned_employee_id: "EMP001",
    as_of_date: "2026-12-28",
    shop_address: "123 Market Road",
    pincode: "560001",
    agent_code: "10000001",
    shop_name: "Fictional Mart",
    alternate_mobile: "8765432109",
    lender: "Fictional NBFC",
    loan_amount: "50000",
    edi: "500.25",
    disbursal_date: "2026-10-01",
    last_payment_date: "2026-12-10",
    latitude: "12.9716",
    longitude: "77.5946",
  };
  const merged = { ...base, ...overrides };
  return OVERDUE_IMPORT_HEADERS.map((h) => merged[h]);
}

describe("overdue CSV parser and validator", () => {
  const agents = new Map([["10000001", "00000000-0000-4000-8000-0000000000a1"]]);

  it("refuses an as_of_date after today", () => {
    const parse = (date: string) =>
      parseAndValidateOverdueCsv({
        csv: buildCsv([validRow({ as_of_date: date })]),
        employees: [ACTIVE_EMP],
        agentIdByCode: agents,
        today: "2026-12-28",
      });
    expect(parse("2026-12-28").valid).toBe(true);
    expect(parse("2026-12-29").errors).toEqual([
      { row: 2, column: "as_of_date", code: "FIELD_OVERDUE_FUTURE_AS_OF_DATE" },
    ]);
  });
  const employees = [ACTIVE_EMP, INACTIVE_EMP];

  it("parses exact decimal rupees into integer paise without floating-point drift", () => {
    expect(parseDecimalRupeesToPaise("19.99")).toBe(1999);
    expect(parseDecimalRupeesToPaise("100")).toBe(10000);
    expect(parseDecimalRupeesToPaise("0.01")).toBe(1);
    expect(parseDecimalRupeesToPaise("0")).toBeNull();
    expect(parseDecimalRupeesToPaise("-10")).toBeNull();
    expect(parseDecimalRupeesToPaise("10.123")).toBeNull();
  });

  it("accepts a valid CSV and links known agent_code without warnings", () => {
    const result = parseAndValidateOverdueCsv({
      csv: buildCsv([validRow()]),
      employees,
      agentIdByCode: agents,
    });
    expect(result.valid).toBe(true);
    expect(result.errorRows).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.asOfDate).toBe("2026-12-28");
    expect(result.rows[0]).toMatchObject({
      loanId: "LN-1001",
      overdueAmountPaise: 125050,
      loanAmountPaise: 5000000,
      ediPaise: 50025,
      dpd: 15,
      assignedEmployeeId: ACTIVE_EMP.id,
      agentId: "00000000-0000-4000-8000-0000000000a1",
    });
  });

  it("emits a non-blocking warning for an unknown agent_code", () => {
    const result = parseAndValidateOverdueCsv({
      csv: buildCsv([validRow({ agent_code: "99999999" })]),
      employees,
      agentIdByCode: agents,
    });
    expect(result.valid).toBe(true);
    expect(result.totalWarnings).toBe(1);
    expect(result.warnings).toEqual([
      { row: 2, column: "agent_code", code: "WARNING_UNKNOWN_AGENT_CODE" },
    ]);
    expect(result.rows[0]?.agentId).toBeNull();
    expect(result.rows[0]?.agentCode).toBe("99999999");
  });

  it("reports each row error for required fields, formats, ranges, inactive/unknown employee, and mixed dates", () => {
    const result = parseAndValidateOverdueCsv({
      csv: buildCsv([
        validRow({ loan_id: "LN-1", as_of_date: "2026-12-28" }),
        validRow({
          loan_id: "",
          customer_name: "",
          customer_mobile: "1234567890",
          customer_type: "partner",
          overdue_amount: "10.999",
          dpd: "-1",
          assigned_employee_id: "EMP002",
          as_of_date: "2026-02-30",
          shop_address: "",
          pincode: "1234",
          alternate_mobile: "5123456789",
          loan_amount: "0",
          edi: "-5",
          disbursal_date: "bad-date",
          last_payment_date: "2026-13-01",
          latitude: "95",
          longitude: "-190",
        }),
        validRow({
          loan_id: "LN-1",
          assigned_employee_id: "MISSING",
          as_of_date: "2026-12-29",
          latitude: "12.9",
          longitude: "",
        }),
      ]),
      employees,
      agentIdByCode: agents,
    });

    expect(result.valid).toBe(false);
    expect(result.errorRows).toBe(2);

    const row3 = result.errors.filter((e) => e.row === 3);
    expect(row3).toEqual(
      expect.arrayContaining([
        { row: 3, column: "loan_id", code: "FIELD_REQUIRED" },
        { row: 3, column: "customer_name", code: "FIELD_REQUIRED" },
        { row: 3, column: "customer_mobile", code: "FIELD_INVALID_MOBILE" },
        { row: 3, column: "customer_type", code: "FIELD_OVERDUE_CUSTOMER_TYPE_INVALID" },
        { row: 3, column: "overdue_amount", code: "FIELD_OVERDUE_AMOUNT_INVALID" },
        { row: 3, column: "dpd", code: "FIELD_OVERDUE_DPD_INVALID" },
        { row: 3, column: "assigned_employee_id", code: "FIELD_OVERDUE_EMPLOYEE_INACTIVE" },
        { row: 3, column: "as_of_date", code: "FIELD_INVALID_DATE" },
        { row: 3, column: "shop_address", code: "FIELD_REQUIRED" },
        { row: 3, column: "pincode", code: "FIELD_INVALID_PINCODE" },
        { row: 3, column: "alternate_mobile", code: "FIELD_INVALID_MOBILE" },
        { row: 3, column: "loan_amount", code: "FIELD_OVERDUE_AMOUNT_INVALID" },
        { row: 3, column: "edi", code: "FIELD_OVERDUE_AMOUNT_INVALID" },
        { row: 3, column: "disbursal_date", code: "FIELD_INVALID_DATE" },
        { row: 3, column: "last_payment_date", code: "FIELD_INVALID_DATE" },
        { row: 3, column: "latitude", code: "FIELD_OVERDUE_COORDINATE_INVALID" },
        { row: 3, column: "longitude", code: "FIELD_OVERDUE_COORDINATE_INVALID" },
      ]),
    );

    const row4 = result.errors.filter((e) => e.row === 4);
    expect(row4).toEqual(
      expect.arrayContaining([
        { row: 4, column: "loan_id", code: "FIELD_OVERDUE_DUPLICATE_LOAN_ID" },
        { row: 4, column: "assigned_employee_id", code: "FIELD_OVERDUE_EMPLOYEE_NOT_FOUND" },
        { row: 4, column: "as_of_date", code: "FIELD_OVERDUE_MIXED_AS_OF_DATE" },
        { row: 4, column: "longitude", code: "FIELD_REQUIRED" },
      ]),
    );
  });

  it("rejects empty files, header-only files, malformed CSVs, and >5000 rows", () => {
    expect(() =>
      parseAndValidateOverdueCsv({ csv: "   \n  ", employees, agentIdByCode: agents }),
    ).toThrow(/empty/i);
    expect(() =>
      parseAndValidateOverdueCsv({
        csv: `${csvRow(OVERDUE_IMPORT_HEADERS)}\n`,
        employees,
        agentIdByCode: agents,
      }),
    ).toThrow(/no overdue loan rows/i);
    expect(() =>
      parseAndValidateOverdueCsv({
        csv: `${csvRow(OVERDUE_IMPORT_HEADERS)}\n"unclosed`,
        employees,
        agentIdByCode: agents,
      }),
    ).toThrow(/quoting/i);
    const tooMany = buildCsv(
      Array.from({ length: 5001 }, (_, i) => validRow({ loan_id: `LN-${i}` })),
    );
    expect(() =>
      parseAndValidateOverdueCsv({ csv: tooMany, employees, agentIdByCode: agents }),
    ).toThrow(/5000/);
  });

  it("caps returned errors at 500 while reporting totalErrors and errorsTruncated", () => {
    const manyErrors = buildCsv(
      Array.from({ length: 550 }, (_, i) =>
        validRow({ loan_id: `LN-${i}`, customer_mobile: "bad", pincode: "bad" }),
      ),
    );
    const result = parseAndValidateOverdueCsv({
      csv: manyErrors,
      employees,
      agentIdByCode: agents,
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(500);
    expect(result.totalErrors).toBe(1100);
    expect(result.errorsTruncated).toBe(true);
  });

  it("provides non-empty EN and HI messages for all overdue error and warning codes", () => {
    for (const [key, entry] of Object.entries(overdueMessages)) {
      expect(entry.en.trim().length, `${key}.en`).toBeGreaterThan(0);
      expect(entry.hi.trim().length, `${key}.hi`).toBeGreaterThan(0);
      expect(entry.hi, `${key}.hi`).toMatch(/[अ-ह]/);
    }
  });
});
