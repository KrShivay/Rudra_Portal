import type { z } from "zod";

export type Portal = "admin" | "kyc" | "support" | "sales";
export type ScopeType = "option_list" | "journey" | "locale" | null;

export interface PermissionEntry {
  readonly code: string;
  readonly portal: Portal;
  readonly labelKey: string;
  readonly label: string;
  readonly description: string;
  readonly scopeType: ScopeType;
}

export interface EffectivePermission {
  permission: string;
  scopes: string[] | null;
}

export const PORTALS: readonly Portal[];
export const portalSchema: z.ZodEnum<{
  admin: "admin";
  kyc: "kyc";
  support: "support";
  sales: "sales";
}>;
export const PERMISSION_CATALOGUE: readonly PermissionEntry[];
export const PERMISSION_CODES: readonly string[];
export const permissionCodeSchema: z.ZodEnum<Record<string, string>>;
export const permissionByCode: ReadonlyMap<string, PermissionEntry>;
export const DEFAULT_PORTAL_FOR_ROLE: Record<string, Portal>;
export const SYSTEM_ROLE_PERMISSIONS: Record<string, readonly string[]>;

export function permissionsForRole(role: string): EffectivePermission[];
export function permissionsForGrants(
  grants: readonly string[] | undefined,
  role: string,
): EffectivePermission[];
export function mergePermissionGrants(
  entries: readonly EffectivePermission[],
): EffectivePermission[];
export function hasPermission(
  effective: readonly EffectivePermission[] | undefined,
  permission: string,
  targetScope?: string,
): boolean;
export function canGrantPermission(
  actorPermissions: readonly EffectivePermission[] | undefined,
  permission: string,
  targetScopes?: readonly string[] | null,
): boolean;
