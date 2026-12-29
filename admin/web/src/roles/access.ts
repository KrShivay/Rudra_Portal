import {
  hasPermission,
  permissionsForRole,
  type EffectivePermission,
} from "@rd/server-kit/permissions";
import type { GetAdminAuthV1MeApiResponse as Profile } from "../api/generated-api";

export const rolesPath = "/roles";

function effectivePermissions(
  profile: Pick<Profile, "role" | "permissions"> | null | undefined,
): readonly EffectivePermission[] {
  if (!profile) return [];
  if (profile.permissions?.length) return profile.permissions;
  return permissionsForRole(profile.role);
}

export function can(
  profile: Pick<Profile, "role" | "permissions"> | null | undefined,
  permission: string,
  scope?: string,
): boolean {
  return hasPermission(effectivePermissions(profile), permission, scope);
}

const ORDERED_PERMITTED_ROUTES: ReadonlyArray<{ path: string; permission: string }> = [
  { path: "/users", permission: "admin.users.read" },
  { path: "/credit/requests", permission: "admin.credit-requests.read" },
  { path: "/agents", permission: "admin.agents.read" },
  { path: "/attendance", permission: "admin.attendance.read" },
  { path: "/support", permission: "support.tickets.read" },
  { path: "/request-lookup", permission: "support.tickets.read" },
  { path: "/iibf", permission: "admin.iibf.read" },
  { path: "/credit/accounts", permission: "admin.credit-accounts.manage" },
  { path: "/banners", permission: "admin.content.manage" },
  { path: "/notices", permission: "admin.content.manage" },
  { path: "/incidents", permission: "admin.incidents.manage" },
  { path: "/downloads", permission: "admin.downloads.manage" },
  { path: "/settings/auth", permission: "admin.auth-settings.read" },
  { path: "/settings/security", permission: "admin.security-settings.read" },
  { path: "/settings/default-services", permission: "admin.default-services.read" },
  { path: "/settings/services", permission: "admin.services.read" },
  { path: "/settings/kyc-reasons", permission: "kyc.reasons.manage" },
  { path: "/settings/lead-options", permission: "admin.sdk-options.edit" },
  { path: "/onboarding-config", permission: "admin.onboarding-config.read" },
  { path: "/languages", permission: "admin.i18n.read" },
  { path: "/sdk-config", permission: "admin.sdk-config.read" },
  { path: "/employees", permission: "admin.employees.read" },
  { path: "/hierarchy", permission: "admin.hierarchy.read" },
  { path: "/reports", permission: "admin.report-config.read" },
  { path: "/overdue", permission: "admin.overdue.read" },
  { path: rolesPath, permission: "admin.roles.manage" },
];

export function firstPermittedPath(
  profile: Pick<Profile, "role" | "permissions"> | null | undefined,
): string {
  for (const route of ORDERED_PERMITTED_ROUTES) {
    if (can(profile, route.permission)) return route.path;
  }
  return "/kyc-account";
}
