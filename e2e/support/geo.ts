import { request as apiRequest, type APIRequestContext } from "@playwright/test";

export const E2E_GEO_COORDS = {
  latitude: 12.9716,
  longitude: 77.5946,
  accuracyM: 10,
} as const;

/** Builds a fresh, precise, non-mock X-Geo header value at call time. */
export function geoHeader(nowMs = Date.now()): string {
  return `${E2E_GEO_COORDS.latitude},${E2E_GEO_COORDS.longitude},${E2E_GEO_COORDS.accuracyM},${Math.trunc(nowMs)},precise`;
}

/** Returns headers containing a fresh X-Geo value merged after any caller headers. */
export function geoHeaders(extra?: Record<string, string>): Record<string, string> {
  return { ...extra, "X-Geo": geoHeader() };
}

type NewContextOptions = Parameters<typeof apiRequest.newContext>[0];

/**
 * Creates a short-lived APIRequestContext seeded with a fresh X-Geo header.
 * Prefer per-request `geoHeaders()` in long-running tests because fixes expire after 300 s.
 */
export function newGeoRequestContext(options: NewContextOptions = {}): Promise<APIRequestContext> {
  const { extraHTTPHeaders, ...rest } = options;
  return apiRequest.newContext({
    ...rest,
    extraHTTPHeaders: geoHeaders(extraHTTPHeaders),
  });
}
