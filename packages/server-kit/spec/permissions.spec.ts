import { describe, expect, it } from "vitest";
import {
  canGrantPermission,
  hasPermission,
  mergePermissionGrants,
  PERMISSION_CATALOGUE,
  PERMISSION_CODES,
  permissionsForRole,
  SYSTEM_ROLE_PERMISSIONS,
} from "@rd/server-kit/permissions";

describe("permissions catalogue", () => {
  it("uses unique <portal>.<area>.<action> codes with label keys and descriptions", () => {
    const seen = new Set<string>();
    for (const entry of PERMISSION_CATALOGUE) {
      expect(entry.code).toMatch(/^(admin|kyc|support|sales)\.[a-z0-9-]+(\.[a-z0-9-]+)+$/);
      expect(entry.code.startsWith(`${entry.portal}.`)).toBe(true);
      expect(entry.labelKey).toBe(`perm.${entry.code}`);
      expect(entry.label.length).toBeGreaterThan(2);
      expect(entry.description.length).toBeGreaterThan(5);
      expect(seen.has(entry.code)).toBe(false);
      seen.add(entry.code);
    }
    expect(PERMISSION_CODES.length).toBe(PERMISSION_CATALOGUE.length);
  });

  it("includes all P9 and PI-1 named permissions", () => {
    const required = [
      "admin.sdk-config.edit",
      "admin.sdk-config.publish",
      "admin.sdk-options.edit",
      "admin.i18n.translate",
      "admin.attendance.correct",
      "admin.roles.manage",
      "kyc.cases.decide",
      "support.tickets.reply",
      "admin.security-settings.read",
      "admin.security-settings.edit",
      "admin.agents.integrity-exemption.manage",
    ];
    for (const code of required) {
      expect(PERMISSION_CODES).toContain(code);
    }
  });

  it("maps every system role to valid catalogue permissions", () => {
    for (const [role, codes] of Object.entries(SYSTEM_ROLE_PERMISSIONS)) {
      expect(codes.length).toBeGreaterThan(0);
      for (const code of codes) {
        expect(PERMISSION_CODES).toContain(code);
      }
      expect(permissionsForRole(role)).toHaveLength(codes.length);
    }
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.roles.manage");
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.employees.read");
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.employees.manage");
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.hierarchy.read");
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.hierarchy.manage");
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.overdue.read");
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.overdue.manage");
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.report-config.read");
    expect(SYSTEM_ROLE_PERMISSIONS.admin).toContain("admin.report-config.manage");
    expect(SYSTEM_ROLE_PERMISSIONS.manager).not.toContain("admin.roles.manage");
    expect(SYSTEM_ROLE_PERMISSIONS.manager).not.toContain("admin.employees.read");
    expect(SYSTEM_ROLE_PERMISSIONS.sales_executive).toEqual([
      "sales.leads.read",
      "sales.leads.create",
      "sales.attendance.self",
      "sales.joiners.read",
      "sales.visits.read",
      "sales.visits.create",
      "sales.dsr.read",
      "sales.reports.read",
      "sales.overdue.read",
      "sales.overdue.capture",
    ]);
    expect(SYSTEM_ROLE_PERMISSIONS.sales_manager).toEqual([
      "sales.team.read",
      "sales.leads.read",
      "sales.leads.create",
      "sales.leads.remap",
      "sales.attendance.self",
      "sales.attendance.team",
      "sales.joiners.read",
      "sales.visits.read",
      "sales.visits.create",
      "sales.dsr.read",
      "sales.reports.read",
      "sales.overdue.read",
      "sales.overdue.capture",
    ]);
  });

  it("merges scoped and unscoped grants accurately", () => {
    const merged = mergePermissionGrants([
      { permission: "admin.sdk-options.edit", scopes: ["business_type"] },
      { permission: "admin.sdk-options.edit", scopes: ["business_potential", "business_type"] },
      { permission: "admin.i18n.translate", scopes: ["mr"] },
      { permission: "admin.i18n.translate", scopes: null },
    ]);
    expect(merged).toEqual([
      { permission: "admin.i18n.translate", scopes: null },
      { permission: "admin.sdk-options.edit", scopes: ["business_potential", "business_type"] },
    ]);
    expect(hasPermission(merged, "admin.sdk-options.edit", "business_type")).toBe(true);
    expect(hasPermission(merged, "admin.sdk-options.edit", "other_list")).toBe(false);
    expect(hasPermission(merged, "admin.sdk-options.edit")).toBe(false);
    expect(hasPermission(merged, "admin.i18n.translate", "hi")).toBe(true);
    expect(hasPermission(merged, "admin.i18n.translate")).toBe(true);
  });

  it("enforces no-escalation in canGrantPermission", () => {
    const scopedActor = [
      { permission: "admin.sdk-options.edit", scopes: ["business_type", "business_potential"] },
    ];
    expect(canGrantPermission(scopedActor, "admin.sdk-options.edit", ["business_type"])).toBe(true);
    expect(canGrantPermission(scopedActor, "admin.sdk-options.edit", ["other"])).toBe(false);
    expect(canGrantPermission(scopedActor, "admin.sdk-options.edit", null)).toBe(false);
    expect(canGrantPermission(scopedActor, "admin.roles.manage", null)).toBe(false);

    const unscopedActor = [{ permission: "admin.sdk-options.edit", scopes: null }];
    expect(canGrantPermission(unscopedActor, "admin.sdk-options.edit", ["other"])).toBe(true);
    expect(canGrantPermission(unscopedActor, "admin.sdk-options.edit", null)).toBe(true);
  });
});

describe("permissionsForGrants", () => {
  it("keeps the former requireGrant rules", async () => {
    const { permissionsForGrants, permissionsForRole, hasPermission } =
      await import("../src/permissions.js");
    const codes = (grants: string[], role: string) =>
      permissionsForGrants(grants, role).map((entry) => entry.permission);
    expect(codes(["kyc_document_verification"], "kyc_officer")).toEqual(["kyc.documents.verify"]);
    expect(codes(["kyc_document_verification"], "kyc_manager")).toEqual(["kyc.documents.verify"]);
    expect(codes(["kyc_document_verification"], "support")).toEqual([]);
    expect(codes(["kyc_crm_agent", "kyc_profile_edit"], "support")).toEqual([
      "kyc.crm.read",
      "kyc.profile.edit",
    ]);
    for (const role of ["kyc_officer", "kyc_manager"]) {
      expect(hasPermission(permissionsForRole(role), "kyc.documents.verify")).toBe(false);
    }
  });
});
