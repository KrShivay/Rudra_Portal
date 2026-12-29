import { expect, it } from "vitest";
import { canRecordVisitForSubject } from "../src/modules/sales/visits.js";

it.each([
  { subjectType: "lead", leadStatus: "new", permission: "sales.visits.create" },
  {
    subjectType: "joiner",
    leadStatus: "approved",
    agentId: "agent",
    permission: "sales.visits.create",
  },
  { subjectType: "overdue_loan", listed: true, permission: "sales.overdue.capture" },
] as const)(
  "checks the reporting line and capture permission for $subjectType",
  ({ permission, ...subject }) => {
    const writable = { ...subject, permissions: [permission], inOwnLine: true };
    expect(canRecordVisitForSubject(writable)).toBe(true);
    expect(canRecordVisitForSubject({ ...writable, inOwnLine: false })).toBe(false);
    expect(
      canRecordVisitForSubject({
        ...writable,
        permissions: ["sales.visits.read", "sales.overdue.read"],
      }),
    ).toBe(false);
    expect(canRecordVisitForSubject({ ...writable, permissions: ["admin.overdue.manage"] })).toBe(
      false,
    );
    expect(
      canRecordVisitForSubject({ ...writable, leadStatus: "not_interested", listed: false }),
    ).toBe(false);
  },
);
