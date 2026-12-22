/**
 * Shared Redis pub/sub channel and payload helpers for SDK config and i18n pack invalidation.
 */

/**
 * @typedef {
 *   | { kind: "brand" | "journey"; key: string; version?: number }
 *   | { kind: "i18n-pack"; locale: string; namespace?: string; version?: number }
 *   | { kind: "i18n-locale"; locale: string }
 * } SdkInvalidationEvent
 */

/**
 * @param {string} [deployEnv]
 * @returns {string}
 */
export function sdkInvalidationChannel(deployEnv = "development") {
  return `rudra:${deployEnv}:sdk:invalidation`;
}

/**
 * @param {SdkInvalidationEvent} event
 * @returns {string}
 */
export function serializeSdkInvalidation(event) {
  return JSON.stringify(event);
}

/**
 * @param {string} raw
 * @returns {SdkInvalidationEvent | null}
 */
export function parseSdkInvalidation(raw) {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (
      (parsed.kind === "brand" || parsed.kind === "journey") &&
      typeof parsed.key === "string" &&
      parsed.key.length > 0
    ) {
      return {
        kind: parsed.kind,
        key: parsed.key,
        ...(typeof parsed.version === "number" ? { version: parsed.version } : {}),
      };
    }
    if (
      parsed.kind === "i18n-pack" &&
      typeof parsed.locale === "string" &&
      parsed.locale.length > 0
    ) {
      return {
        kind: "i18n-pack",
        locale: parsed.locale,
        ...(typeof parsed.namespace === "string" ? { namespace: parsed.namespace } : {}),
        ...(typeof parsed.version === "number" ? { version: parsed.version } : {}),
      };
    }
    if (
      parsed.kind === "i18n-locale" &&
      typeof parsed.locale === "string" &&
      parsed.locale.length > 0
    ) {
      return {
        kind: "i18n-locale",
        locale: parsed.locale,
      };
    }
    return null;
  } catch {
    return null;
  }
}
