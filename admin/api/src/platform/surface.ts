export type AdminRouteSurface = "infra" | "kyc" | "adminPublic" | "admin" | "unknown";

const infraRoutes = new Set(["/healthz", "/readyz", "/metrics"]);

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * Classifies an admin-api route path by surface so CORS/KYC-origin checks
 * and OpenAPI security share one fail-closed decision.
 */
export function classifyAdminRouteSurface(routeOrUrl: string | undefined): AdminRouteSurface {
  if (!routeOrUrl) return "unknown";
  const path = routeOrUrl.split("?", 1)[0] ?? "";
  if (infraRoutes.has(path)) return "infra";
  if (matchesPrefix(path, "/kyc")) return "kyc";
  if (path === "/admin/config/v1/brand" || matchesPrefix(path, "/admin/i18n/v1/public")) {
    return "adminPublic";
  }
  if (matchesPrefix(path, "/admin")) return "admin";
  return "unknown";
}
