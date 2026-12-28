export type RouteSurface =
  | "infra"
  | "sim"
  | "partner"
  | "onboarding"
  | "sdk"
  | "app"
  | "sales"
  | "field"
  | "portalPublic"
  | "portal"
  | "unknown";

const infraRoutes = new Set(["/healthz", "/readyz", "/metrics"]);

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * Classifies a BFF route path by surface so location, CSRF, no-store,
 * token-surface guards, and metrics share one fail-closed decision.
 * Onboarding is checked before generic `/sdk` because it lives at
 * `/sdk/onboarding/v1` while using its own applicant bearer token.
 */
export function classifyRouteSurface(routeOrUrl: string | undefined): RouteSurface {
  if (!routeOrUrl) return "unknown";
  const path = routeOrUrl.split("?", 1)[0] ?? "";
  if (infraRoutes.has(path)) return "infra";
  if (matchesPrefix(path, "/_sim")) return "sim";
  if (matchesPrefix(path, "/partner")) return "partner";
  if (matchesPrefix(path, "/sdk/onboarding/v1")) return "onboarding";
  if (matchesPrefix(path, "/sdk")) return "sdk";
  if (matchesPrefix(path, "/app")) return "app";
  if (matchesPrefix(path, "/sales")) return "sales";
  if (matchesPrefix(path, "/field")) return "field";
  if (matchesPrefix(path, "/portal/config") || matchesPrefix(path, "/portal/i18n")) {
    return "portalPublic";
  }
  if (matchesPrefix(path, "/portal")) return "portal";
  return "unknown";
}
