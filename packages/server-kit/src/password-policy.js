import { z } from "zod";
import { commonPasswords } from "./common-passwords.js";

const common = new Set(commonPasswords);
/** @type {Record<string, string>} */
const leet = {
  0: "o",
  1: "i",
  3: "e",
  4: "a",
  5: "s",
  7: "t",
  "@": "a",
  $: "s",
};
/** @param {string} value */
const fold = (value) => value.normalize("NFKC").toLowerCase();
/** @param {string} value */
const unleets = (value) =>
  value.replace(/[013457@$]/g, (char) => /** @type {string} */ (leet[char]));

/**
 * @param {string} lower
 * @param {string} normalized
 */
function isCommon(lower, normalized) {
  const coreLength = lower.replace(/[^\p{L}\p{M}]+$/u, "").length;
  // A trailing digit can belong to the word (e.g. "w3lc0m3") or its decoration.
  for (let end = lower.length; end >= coreLength; end--) {
    if (common.has(lower.slice(0, end)) || common.has(normalized.slice(0, end))) return true;
  }
  return false;
}

/**
 * @param {string[]} chars
 * @param {number} minimum
 */
function hasLongRun(chars, minimum) {
  let sequence = 1;
  let previousStep = 0;
  for (let i = 1; i < chars.length; i++) {
    const previous = /** @type {string} */ (chars[i - 1]);
    const current = /** @type {string} */ (chars[i]);
    const step = current.charCodeAt(0) - previous.charCodeAt(0);
    if (
      Math.abs(step) === 1 &&
      ((/^[a-z]$/.test(previous) && /^[a-z]$/.test(current)) ||
        (/^[0-9]$/.test(previous) && /^[0-9]$/.test(current)))
    ) {
      sequence = step === previousStep ? sequence + 1 : 2;
      if (sequence >= minimum) return true;
    } else {
      sequence = 1;
    }
    previousStep = step;
  }

  // Matching a prior period detects both single-character and repeated-block runs.
  for (let period = 1; period <= Math.floor(chars.length / 2); period++) {
    const threshold = Math.max(minimum, period * 2);
    let run = period;
    for (let i = period; i < chars.length; i++) {
      run = chars[i] === chars[i - period] ? run + 1 : period;
      if (run >= threshold) return true;
    }
  }
  return false;
}

/**
 * @param {string} password
 * @param {{ mobile?: string, name?: string }} ctx
 * @returns {null | "COMMON" | "PERSONAL" | "REPETITIVE"}
 */
export function passwordProblem(password, ctx) {
  const lower = fold(password);
  const normalized = unleets(lower);
  if (isCommon(lower, normalized)) return "COMMON";

  const mobile = fold(ctx.mobile ?? "").replace(/\D/g, "");
  const nameTokens = fold(ctx.name ?? "").match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  if (
    (mobile !== "" && lower.includes(mobile.slice(-6))) ||
    nameTokens.some(
      (token) => [...token].length >= 4 && (lower.includes(token) || normalized.includes(token)),
    )
  )
    return "PERSONAL";

  const chars = [...lower];
  if (new Set(chars).size <= 3 || hasLongRun(chars, Math.ceil(chars.length * 0.75)))
    return "REPETITIVE";

  return null;
}

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 20;

/**
 * Rule for a password being set; sign-in and current passwords are never checked with it.
 * Lengths are code points of the string exactly as it is hashed (no trim or normalisation).
 */
export const newPasswordSchema = z
  .string()
  .superRefine((value, ctx) => {
    // A code point is at most two UTF-16 units, so oversized input is never expanded.
    const length = value.length > PASSWORD_MAX_LENGTH * 2 ? value.length : [...value].length;
    if (length < PASSWORD_MIN_LENGTH || length > PASSWORD_MAX_LENGTH)
      ctx.addIssue({ code: "custom", message: "FIELD_PASSWORD_LENGTH" });
    else if (!/[A-Za-z]/.test(value) || !/\d/.test(value) || /[\p{Cc}\p{Cs}]/u.test(value))
      ctx.addIssue({ code: "custom", message: "FIELD_PASSWORD_COMPOSITION" });
  })
  // JSON Schema counts code points too, so the published bounds match the check above.
  .meta({ minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH });
