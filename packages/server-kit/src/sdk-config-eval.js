const latinScript = /^[\p{Script_Extensions=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;
const controlChars = /\p{Cc}/u;

const MOBILE_IN_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PINCODE_RE = /^[1-9]\d{5}$/;
const PAN_RE = /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/;
const AADHAAR_RE = /^[2-9]\d{11}$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/** @param {string} digits */
function verhoeffCheck(digits) {
  let c = 0;
  for (let i = 0; i < digits.length; i += 1) {
    const digit = Number(digits[digits.length - 1 - i]);
    const row = VERHOEFF_D[c];
    const pRow = VERHOEFF_P[i % 8];
    if (!row || !pRow) return false;
    const pVal = pRow[digit];
    if (pVal === undefined) return false;
    c = row[pVal] ?? -1;
    if (c < 0) return false;
  }
  return c === 0;
}

/** @param {unknown} value */
function isEmptyValue(value) {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

/** @param {unknown} value */
function isEmptyForRequired(value) {
  if (isEmptyValue(value)) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  if (value === false) return true;
  return false;
}

/**
 * Converts a number or non-empty numeric string to a finite number, or null.
 * @param {unknown} value
 * @returns {number | null}
 */
function toFiniteNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * @param {unknown} a
 * @param {unknown} b
 */
function scalarEquals(a, b) {
  if (a === b) return true;
  if (typeof a === "boolean" || typeof b === "boolean") return false;
  const na = toFiniteNumber(a);
  const nb = toFiniteNumber(b);
  if (na !== null && nb !== null) return na === nb;
  return false;
}

/**
 * Evaluates a condition tree against a values map.
 * @param {import("./sdk-config.js").Condition} cond
 * @param {Record<string, unknown>} values
 * @returns {boolean}
 */
export function evaluateCondition(cond, values) {
  if ("all" in cond) {
    return cond.all.every((child) => evaluateCondition(child, values));
  }
  if ("any" in cond) {
    return cond.any.some((child) => evaluateCondition(child, values));
  }
  const fieldVal = values[cond.field];
  switch (cond.op) {
    case "empty":
      return isEmptyValue(fieldVal);
    case "notEmpty":
      return !isEmptyValue(fieldVal);
    case "eq":
      if (fieldVal === undefined || fieldVal === null) return false;
      if (Array.isArray(fieldVal)) return fieldVal.some((item) => scalarEquals(item, cond.value));
      return scalarEquals(fieldVal, cond.value);
    case "ne":
      if (fieldVal === undefined || fieldVal === null) return true;
      if (Array.isArray(fieldVal)) return !fieldVal.some((item) => scalarEquals(item, cond.value));
      return !scalarEquals(fieldVal, cond.value);
    case "in":
      if (fieldVal === undefined || fieldVal === null) return false;
      if (Array.isArray(fieldVal)) {
        return fieldVal.some((item) => cond.value.some((target) => scalarEquals(item, target)));
      }
      return cond.value.some((target) => scalarEquals(fieldVal, target));
    case "notIn":
      if (fieldVal === undefined || fieldVal === null) return true;
      if (Array.isArray(fieldVal)) {
        return !fieldVal.some((item) => cond.value.some((target) => scalarEquals(item, target)));
      }
      return !cond.value.some((target) => scalarEquals(fieldVal, target));
    case "hasFlag": {
      const flags = values[`${cond.field}#flags`];
      return Array.isArray(flags) && flags.includes(cond.value);
    }
    case "gt":
    case "lt": {
      const na = toFiniteNumber(fieldVal);
      const nb = toFiniteNumber(cond.value);
      if (na !== null && nb !== null) {
        return cond.op === "gt" ? na > nb : na < nb;
      }
      if (
        typeof fieldVal === "string" &&
        typeof cond.value === "string" &&
        ISO_DATE_RE.test(fieldVal) &&
        ISO_DATE_RE.test(cond.value)
      ) {
        return cond.op === "gt" ? fieldVal > cond.value : fieldVal < cond.value;
      }
      return false;
    }
  }
}

/**
 * Formats an instant in the given IANA timezone into date/time parts.
 * @param {string} isoInstant
 * @param {string} timeZone
 */
function zonedParts(isoInstant, timeZone) {
  const date = new Date(isoInstant);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ISO timestamp: ${isoInstant}`);
  }
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  /** @type {Record<string, string>} */
  const parts = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    yyyy: parts.year ?? "0000",
    MM: parts.month ?? "00",
    dd: parts.day ?? "00",
    HH: parts.hour ?? "00",
    mm: parts.minute ?? "00",
    ss: parts.second ?? "00",
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    hhmm: `${parts.hour}:${parts.minute}`,
  };
}

/**
 * @param {number} year
 * @param {number} month 1..12
 */
function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Resolves `YYYY-MM-DD`, `today`, or `±Nd|±Nm|±Ny` in `timeZone` from `now`.
 * @param {string} bound
 * @param {{ now: string, timeZone?: string }} ctx
 * @returns {string}
 */
export function resolveDateBound(bound, ctx) {
  if (ISO_DATE_RE.test(bound)) return bound;
  const tz = ctx.timeZone ?? "Asia/Kolkata";
  const nowParts = zonedParts(ctx.now, tz);
  if (bound === "today") return nowParts.isoDate;

  const match = /^([+-])(\d+)([dmy])$/.exec(bound);
  if (!match) throw new Error(`Invalid date bound: ${bound}`);
  const sign = match[1] === "-" ? -1 : 1;
  const amount = Number(match[2]) * sign;
  const unit = match[3];

  if (unit === "d") {
    const dt = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + amount));
    return dt.toISOString().slice(0, 10);
  }
  if (unit === "m") {
    const totalMonths = nowParts.year * 12 + (nowParts.month - 1) + amount;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
    const targetDay = Math.min(nowParts.day, daysInMonth(targetYear, targetMonth));
    return `${String(targetYear).padStart(4, "0")}-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
  }
  const targetYear = nowParts.year + amount;
  const targetDay = Math.min(nowParts.day, daysInMonth(targetYear, nowParts.month));
  return `${String(targetYear).padStart(4, "0")}-${String(nowParts.month).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

/** @param {unknown} value */
function isValidCalendarDate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return false;
  return d >= 1 && d <= daysInMonth(y, m);
}

/**
 * @param {import("./sdk-config.js").ValidationRule} rule
 * @param {unknown} value
 * @param {{ now: string, timeZone?: string, values?: Record<string, unknown> }} ctx
 * @returns {boolean} true if the value passes the rule
 */
function passesRule(rule, value, ctx) {
  const tz = ctx.timeZone ?? "Asia/Kolkata";
  const allValues = ctx.values ?? {};

  switch (rule.type) {
    case "required":
      return !isEmptyForRequired(value);
    case "minLength":
      return typeof value === "string" && value.length >= rule.min;
    case "maxLength":
      return typeof value === "string" && value.length <= rule.max;
    case "pattern":
      return typeof value === "string" && new RegExp(rule.pattern).test(value);
    case "min": {
      const n = toFiniteNumber(value);
      return n !== null && n >= rule.min;
    }
    case "max": {
      const n = toFiniteNumber(value);
      return n !== null && n <= rule.max;
    }
    case "dateMin":
      return (
        isValidCalendarDate(value) &&
        /** @type {string} */ (value) >= resolveDateBound(rule.date, ctx)
      );
    case "dateMax":
      return (
        isValidCalendarDate(value) &&
        /** @type {string} */ (value) <= resolveDateBound(rule.date, ctx)
      );
    case "timeNotPastIfToday": {
      if (typeof value !== "string" || !HHMM_RE.test(value)) return false;
      const dateVal = allValues[rule.dateField];
      const nowParts = zonedParts(ctx.now, tz);
      if (dateVal === nowParts.isoDate) {
        return value >= nowParts.hhmm;
      }
      return true;
    }
    case "timeNotFutureIfToday": {
      if (typeof value !== "string" || !HHMM_RE.test(value)) return false;
      const dateVal = allValues[rule.dateField];
      const nowParts = zonedParts(ctx.now, tz);
      if (dateVal === nowParts.isoDate) {
        return value <= nowParts.hhmm;
      }
      return true;
    }
    case "mobileIN":
      return typeof value === "string" && MOBILE_IN_RE.test(value);
    case "email":
      return typeof value === "string" && EMAIL_RE.test(value.trim());
    case "pincode":
      return typeof value === "string" && PINCODE_RE.test(value);
    case "pan":
      return typeof value === "string" && PAN_RE.test(value);
    case "aadhaar":
      return typeof value === "string" && AADHAAR_RE.test(value) && verhoeffCheck(value);
    case "ifsc":
      return typeof value === "string" && IFSC_RE.test(value);
    case "latinOnly":
      return typeof value === "string" && latinScript.test(value) && !controlChars.test(value);
    case "equalsField":
      return scalarEquals(value, allValues[rule.field]);
    case "fileCount": {
      const arr = Array.isArray(value) ? value : [];
      if (rule.min !== undefined && arr.length < rule.min) return false;
      if (rule.max !== undefined && arr.length > rule.max) return false;
      return true;
    }
    case "fileSize": {
      const items = Array.isArray(value) ? value : [value];
      return items.every((item) => {
        if (!item || typeof item !== "object") return false;
        const size =
          /** @type {{ sizeBytes?: unknown, size?: unknown }} */ (item).sizeBytes ??
          /** @type {{ size?: unknown }} */ (item).size;
        return typeof size === "number" && size >= 0 && size <= rule.maxBytes;
      });
    }
    case "fileMime": {
      const items = Array.isArray(value) ? value : [value];
      return items.every((item) => {
        if (!item || typeof item !== "object") return false;
        const mime =
          /** @type {{ mimeType?: unknown, type?: unknown }} */ (item).mimeType ??
          /** @type {{ type?: unknown }} */ (item).type;
        return typeof mime === "string" && rule.mimeTypes.includes(mime);
      });
    }
    case "faceRequired": {
      const items = Array.isArray(value) ? value : [value];
      const minFaces = rule.minFaces ?? 1;
      const maxFaces = rule.maxFaces ?? 1;
      return (
        items.length > 0 &&
        items.every((item) => {
          if (!item || typeof item !== "object") return false;
          const fc = /** @type {{ faceCount?: unknown }} */ (item).faceCount;
          return typeof fc === "number" && fc >= minFaces && fc <= maxFaces;
        })
      );
    }
    case "livenessRequired": {
      const items = Array.isArray(value) ? value : [value];
      return (
        items.length > 0 &&
        items.every((item) => {
          if (!item || typeof item !== "object") return false;
          return /** @type {{ livenessPassed?: unknown }} */ (item).livenessPassed === true;
        })
      );
    }
  }
}

/**
 * Validates each configured part of an `addressBlock` field, returning errors keyed `"<fieldKey>.<part>"`.
 * @param {import("./sdk-config.js").FormField} field
 * @param {unknown} value
 * @param {{ now: string, timeZone?: string, values?: Record<string, unknown> }} ctx
 * @returns {Record<string, string[]>}
 */
function validateAddressBlockParts(field, value, ctx) {
  /** @type {Record<string, string[]>} */
  const out = {};
  const parts = field.addressConfig?.parts;
  if (!parts) return out;
  const addrObj =
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? /** @type {Record<string, unknown>} */ (value)
      : {};
  for (const [partName, partSpec] of Object.entries(parts)) {
    if (!partSpec) continue;
    /** @type {import("./sdk-config.js").FormField} */
    const synthetic = {
      key: `${field.key}.${partName}`,
      type: "text",
      label: partSpec.label,
      required: partSpec.required,
      requiredIf: partSpec.requiredIf,
      rules: partSpec.rules,
    };
    const errs = validateField(synthetic, addrObj[partName], ctx);
    if (errs.length > 0) {
      out[`${field.key}.${partName}`] = errs;
    }
  }
  return out;
}

/**
 * Validates a single field and returns an array of failing message keys.
 * @param {import("./sdk-config.js").FormField} field
 * @param {unknown} value
 * @param {{ now: string, timeZone?: string, values?: Record<string, unknown> }} ctx
 * @returns {string[]}
 */
export function validateField(field, value, ctx) {
  const allValues = ctx.values ?? {};
  if (field.visibleIf && !evaluateCondition(field.visibleIf, allValues)) {
    return [];
  }
  if (field.enabledIf && !evaluateCondition(field.enabledIf, allValues)) {
    return [];
  }
  if (field.type === "addressBlock" && field.addressConfig?.parts) {
    return Object.values(validateAddressBlockParts(field, value, ctx)).flat();
  }

  const isRequired =
    field.required === true ||
    (field.requiredIf ? evaluateCondition(field.requiredIf, allValues) : false);
  const rules = field.rules ?? [];
  const requiredRule = rules.find((r) => r.type === "required");
  const errors = [];

  if (isRequired && isEmptyForRequired(value)) {
    errors.push(requiredRule ? requiredRule.message.key : "sdk.validation.required");
    return errors;
  }

  if (isEmptyValue(value) || (typeof value === "string" && value.trim() === "")) {
    return errors;
  }

  for (const rule of rules) {
    if (rule.type === "required") continue;
    if (!passesRule(rule, value, ctx)) {
      errors.push(rule.message.key);
    }
  }
  return errors;
}

/**
 * Validates a journey step and returns `{ [fieldKey]: messageKey[] }`.
 * Hidden/disabled fields are not validated.
 * @param {import("./sdk-config.js").JourneyStep} step
 * @param {Record<string, unknown>} values
 * @param {{ now: string, timeZone?: string }} ctx
 * @returns {Record<string, string[]>}
 */
export function validateStep(step, values, ctx) {
  /** @type {Record<string, string[]>} */
  const out = {};
  const fullCtx = { ...ctx, values };

  if (step.kind === "form") {
    for (const page of step.pages) {
      for (const field of page.fields) {
        if (
          field.type === "sectionHeader" ||
          field.type === "infoBanner" ||
          field.type === "divider"
        ) {
          continue;
        }
        if (field.type === "addressBlock" && field.addressConfig?.parts) {
          if (field.visibleIf && !evaluateCondition(field.visibleIf, values)) continue;
          if (field.enabledIf && !evaluateCondition(field.enabledIf, values)) continue;
          Object.assign(out, validateAddressBlockParts(field, values[field.key], fullCtx));
          continue;
        }
        const errs = validateField(field, values[field.key], fullCtx);
        if (errs.length > 0) out[field.key] = errs;
      }
    }
    return out;
  }

  if (step.kind === "capture") {
    const key = step.outputKey ?? step.id;
    const isReq =
      step.required || (step.requiredIf ? evaluateCondition(step.requiredIf, values) : false);
    if (isReq && isEmptyForRequired(values[key])) {
      out[key] = ["sdk.validation.required"];
    }
    return out;
  }

  if (step.kind === "schedule") {
    const dateKey = step.dateKey ?? "schedule";
    const startKey = step.startTimeKey ?? "startTime";
    const dateVal = values[dateKey];
    const startVal = values[startKey];

    const dateErrs = [];
    if (isEmptyForRequired(dateVal)) {
      dateErrs.push("sdk.validation.required");
    } else {
      if (
        !isValidCalendarDate(dateVal) ||
        /** @type {string} */ (dateVal) < resolveDateBound(step.minDate, ctx)
      ) {
        dateErrs.push("sdk.schedule.dateMin");
      }
      if (
        step.maxDate &&
        (!isValidCalendarDate(dateVal) ||
          /** @type {string} */ (dateVal) > resolveDateBound(step.maxDate, ctx))
      ) {
        dateErrs.push("sdk.schedule.dateMax");
      }
    }
    if (dateErrs.length > 0) out[dateKey] = dateErrs;

    const timeErrs = [];
    if (isEmptyForRequired(startVal)) {
      timeErrs.push("sdk.validation.required");
    } else if (step.notPastIfToday) {
      const ok = passesRule(
        {
          type: "timeNotPastIfToday",
          dateField: dateKey,
          message: { key: "sdk.schedule.timePast", en: "Time cannot be in the past" },
        },
        startVal,
        fullCtx,
      );
      if (!ok) timeErrs.push("sdk.schedule.timePast");
    }
    if (timeErrs.length > 0) out[startKey] = timeErrs;

    const remarksReq =
      step.remarksRequired ||
      (step.remarksRequiredIf ? evaluateCondition(step.remarksRequiredIf, values) : false);
    const remarksField = /** @type {import("./sdk-config.js").FormField} */ ({
      key: "remarks",
      type: "multiline",
      required: remarksReq,
      rules: step.remarksRules,
    });
    const remarksErrs = validateField(remarksField, values.remarks, fullCtx);
    if (remarksErrs.length > 0) out.remarks = remarksErrs;

    if (step.detailsRequired && isEmptyForRequired(values.details)) {
      out.details = ["sdk.validation.required"];
    }
  }

  return out;
}

/**
 * Resolves the next step id for a step given current values, or null for terminal/choice steps.
 * @param {import("./sdk-config.js").JourneyStep} step
 * @param {Record<string, unknown>} values
 * @returns {string | null}
 */
export function resolveNext(step, values) {
  if (step.kind === "choice" || step.kind === "result" || step.kind === "hostAction") {
    return null;
  }
  if (typeof step.next === "string") {
    return step.next;
  }
  for (const branch of step.next) {
    if (branch.when === undefined || evaluateCondition(branch.when, values)) {
      return branch.goto;
    }
  }
  return null;
}

/**
 * Applies a sequence of payload transforms to a value.
 * @param {unknown} value
 * @param {import("./sdk-config.js").FieldTransform[]} transforms
 * @param {{ now?: string, timeZone?: string }} [ctx]
 * @returns {unknown}
 */
export function applyTransforms(value, transforms, ctx) {
  let current = value;
  const tz = ctx?.timeZone ?? "Asia/Kolkata";
  for (const t of transforms) {
    switch (t.type) {
      case "wrapArray":
        if (current === undefined || current === null) current = [];
        else if (!Array.isArray(current)) current = [current];
        break;
      case "join":
        current = Array.isArray(current) ? current.join(t.sep) : String(current ?? "");
        break;
      case "split":
        if (typeof current === "string") {
          current = current === "" ? [] : current.split(t.sep);
        } else if (!Array.isArray(current)) {
          current = [];
        }
        break;
      case "toNumber": {
        const n = toFiniteNumber(current);
        if (n !== null) current = n;
        break;
      }
      case "toString":
        current = current === undefined || current === null ? "" : String(current);
        break;
      case "trim":
        if (typeof current === "string") current = current.trim();
        break;
      case "upper":
        if (typeof current === "string") current = current.toUpperCase();
        break;
      case "lower":
        if (typeof current === "string") current = current.toLowerCase();
        break;
      case "dateFormat": {
        if (typeof current === "string" && current !== "") {
          const iso = ISO_DATE_RE.test(current) ? `${current}T00:00:00Z` : current;
          const parts = zonedParts(iso, ISO_DATE_RE.test(current) ? "UTC" : tz);
          current = t.pattern
            .replace(/yyyy/g, parts.yyyy)
            .replace(/MM/g, parts.MM)
            .replace(/dd/g, parts.dd)
            .replace(/HH/g, parts.HH)
            .replace(/mm/g, parts.mm)
            .replace(/ss/g, parts.ss);
        }
        break;
      }
      case "constant":
        current = t.value;
        break;
    }
  }
  return current;
}

/**
 * Builds a submit payload for `targetId` from `journey` and `values`.
 * Hidden fields are dropped; `sensitive` fields are included in the payload.
 * @param {import("./sdk-config.js").JourneyConfig} journey
 * @param {string} targetId
 * @param {Record<string, unknown>} values
 * @param {{ now?: string, timeZone?: string }} [ctx]
 * @returns {Record<string, unknown>}
 */
export function buildPayload(journey, targetId, values, ctx) {
  const target = journey.submitTargets[targetId];
  if (!target) {
    throw new Error(`Unknown submit target: ${targetId}`);
  }
  /** @type {Record<string, unknown>} */
  const payload = {};

  for (const step of journey.steps) {
    if (step.kind !== "form") continue;
    for (const page of step.pages) {
      for (const field of page.fields) {
        if (
          field.type === "sectionHeader" ||
          field.type === "infoBanner" ||
          field.type === "divider"
        ) {
          continue;
        }
        if (field.visibleIf && !evaluateCondition(field.visibleIf, values)) {
          continue;
        }
        if (field.type === "addressBlock" && field.addressConfig?.parts) {
          const val = values[field.key];
          if (val !== null && typeof val === "object" && !Array.isArray(val)) {
            const addrObj = /** @type {Record<string, unknown>} */ (val);
            for (const [partName, partSpec] of Object.entries(field.addressConfig.parts)) {
              if (!partSpec || addrObj[partName] === undefined) continue;
              payload[partSpec.payloadKey] = addrObj[partName];
            }
            if (field.addressConfig.sourcePayloadKey && addrObj.source !== undefined) {
              payload[field.addressConfig.sourcePayloadKey] = addrObj.source;
            }
          }
          continue;
        }
        if (values[field.key] === undefined) {
          continue;
        }
        const pk = field.payloadKey ?? field.key;
        payload[pk] = values[field.key];
      }
    }
  }

  for (const [key, val] of Object.entries(target.staticFields ?? {})) {
    payload[key] = val;
  }

  for (const [key, transforms] of Object.entries(target.transforms ?? {})) {
    if (payload[key] !== undefined || transforms.some((t) => t.type === "constant")) {
      payload[key] = applyTransforms(payload[key], transforms, ctx);
    }
  }

  return payload;
}

/**
 * Reads a dot path with optional `[index]` segments (e.g. `a.b[0].c`) from an object.
 * @param {unknown} obj
 * @param {string} path
 * @returns {unknown}
 */
export function readPath(obj, path) {
  if (obj === null || obj === undefined || path === "") return undefined;
  /** @type {unknown} */
  let current = obj;
  const segments = path.split(".");
  for (const segment of segments) {
    const partRe = /^([a-zA-Z_][a-zA-Z0-9_]*)((?:\[\d+\])*)$/;
    const match = partRe.exec(segment);
    if (!match) return undefined;
    const prop = match[1];
    const indexes = match[2];
    if (current === null || typeof current !== "object" || Array.isArray(current)) {
      return undefined;
    }
    // Own properties only: "constructor" or "__proto__" must not reach the prototype.
    if (!Object.hasOwn(current, /** @type {string} */ (prop))) return undefined;
    current = /** @type {Record<string, unknown>} */ (current)[/** @type {string} */ (prop)];
    if (indexes) {
      const idxMatches = indexes.matchAll(/\[(\d+)\]/g);
      for (const m of idxMatches) {
        if (!Array.isArray(current)) return undefined;
        const idx = Number(m[1]);
        current = current[idx];
      }
    }
    if (current === undefined) return undefined;
  }
  return current;
}

/**
 * Evaluates an HTTP response against a submit target's success and sessionExpired rules.
 * @param {import("./sdk-config.js").SubmitTarget} target
 * @param {number} httpStatus
 * @param {unknown} body
 */
export function evaluateSuccess(target, httpStatus, body) {
  if (target.sessionExpired && target.sessionExpired.httpStatus.includes(httpStatus)) {
    const looksHtml = typeof body === "string" && /<html|<body|<!doctype/i.test(body);
    if (!target.sessionExpired.htmlBody || looksHtml) {
      return {
        ok: false,
        sessionExpired: true,
        message: null,
        reference: null,
        nextStep: null,
      };
    }
  }

  const statusOk =
    target.success.httpStatus === "2xx"
      ? httpStatus >= 200 && httpStatus <= 299
      : target.success.httpStatus.includes(httpStatus);

  let bodyOk = true;
  if (target.success.jsonPath !== undefined) {
    const actual = readPath(body, target.success.jsonPath);
    bodyOk =
      target.success.equals !== undefined
        ? scalarEquals(actual, target.success.equals)
        : actual !== undefined && actual !== null && actual !== false;
  }

  const msg = target.messagePath ? readPath(body, target.messagePath) : undefined;
  const ref = target.referencePath ? readPath(body, target.referencePath) : undefined;
  const next = target.nextStepPath ? readPath(body, target.nextStepPath) : undefined;

  return {
    ok: statusOk && bodyOk,
    sessionExpired: false,
    message: typeof msg === "string" ? msg : null,
    reference: typeof ref === "string" || typeof ref === "number" ? String(ref) : null,
    nextStep: typeof next === "string" ? next : null,
  };
}
