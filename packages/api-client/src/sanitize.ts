const SENSITIVE_KEYS = new Set([
  "aadhaar",
  "otp",
  "pid",
  "piddata",
  "pin",
  "tpin",
  "newpin",
  "newtpin",
  "password",
]);
const MAX_DEPTH = 12;

const isSensitiveKey = (key: string) => {
  const normalised = key.toLowerCase();
  return SENSITIVE_KEYS.has(normalised) || normalised.includes("password");
};

/** Copies a value with sensitive keys redacted; used for Redux DevTools only. */
export function sanitizeForDevTools<T>(value: T, depth = 0): T {
  if (depth > MAX_DEPTH || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeForDevTools(item, depth + 1)) as T;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      isSensitiveKey(key) && item !== undefined && item !== null
        ? "[redacted]"
        : sanitizeForDevTools(item, depth + 1),
    ]),
  ) as T;
}
