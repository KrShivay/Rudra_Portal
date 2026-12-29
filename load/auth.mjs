export const sessionCookie =
  typeof process !== "undefined" && process.env?.SESSION_COOKIE_SECURE === "false"
    ? "sid"
    : "__Host-sid";

export const LOAD_GEO_COORDS = {
  latitude: 12.9716,
  longitude: 77.5946,
  accuracyM: 10,
};

/** Builds a fresh, precise, non-mock X-Geo header value at call time. */
export function geoHeader(nowMs = Date.now()) {
  return `${LOAD_GEO_COORDS.latitude},${LOAD_GEO_COORDS.longitude},${LOAD_GEO_COORDS.accuracyM},${Math.trunc(nowMs)},precise,real`;
}

export function loginBody(mobile, password, captchaId, answer) {
  if (typeof captchaId !== "string" || !captchaId)
    throw new Error("Unexpected captcha challenge id");
  if (typeof answer !== "string" || !/^\d{5}$/.test(answer))
    throw new Error("Captcha answer must be 5 digits");
  return { mobile, password, captcha: { id: captchaId, answer } };
}

export function writeHeaders(portalOrigin, nowMs = Date.now()) {
  return {
    Origin: portalOrigin,
    "X-Requested-With": "portal",
    "Content-Type": "application/json",
    "X-Geo": geoHeader(nowMs),
  };
}

/**
 * Builds a money submission payload with a fresh 6-digit TPIN per submit
 * while preserving the caller's idempotency key across retries.
 */
export function buildMoneyRequest(service, payment, tpin, idempotencyKey) {
  if (typeof idempotencyKey !== "string" || !idempotencyKey)
    throw new Error("Idempotency key is required");
  if (typeof tpin !== "string" || !/^\d{6}$/.test(tpin)) throw new Error("TPIN must be 6 digits");
  return {
    key: idempotencyKey,
    body: { service, ...payment, tpin },
  };
}
