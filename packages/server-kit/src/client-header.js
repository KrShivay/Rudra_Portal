export const CLIENT_HEADER_PATTERN =
  /^[a-z0-9-]{1,32}(?:\/[a-z0-9-]{1,32})?@[A-Za-z0-9._+-]{1,40}$/;
export const CLIENT_HEADER_MAX_LENGTH = 100;

/**
 * Validate an X-Client header (<app>[/<module>]@<version>).
 * Invalid, oversized, or non-string values are treated as absent.
 *
 * @param {string | string[] | undefined} raw
 * @returns {string | undefined}
 */
export function parseClientHeader(raw) {
  if (typeof raw !== "string" || raw.length > CLIENT_HEADER_MAX_LENGTH) return undefined;
  return CLIENT_HEADER_PATTERN.test(raw) ? raw : undefined;
}

/**
 * Extract the low-cardinality <app>[/<module>] label (without version) for metrics.
 *
 * @param {string | string[] | undefined} raw
 * @returns {string}
 */
export function clientMetricLabel(raw) {
  const parsed = parseClientHeader(raw);
  if (!parsed) return "unknown";
  return parsed.slice(0, parsed.indexOf("@"));
}
