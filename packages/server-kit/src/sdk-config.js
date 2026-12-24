import { z } from "zod";
import { hasNestedQuantifiers } from "./onboarding-config.js";
import { palettes as palettesJson } from "./sdk-palettes.js";

const latinScript = /^[\p{Script_Extensions=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;
const controlChars = /\p{Cc}/u;

const MESSAGE_KEY_RE = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_-]+)+$/;
const ID_RE = /^[a-z][a-zA-Z0-9_-]{0,63}$/;
const FIELD_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/;
const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const DOT_PATH_RE = /^[a-zA-Z_][a-zA-Z0-9_]*(\[\d+\])*(\.[a-zA-Z_][a-zA-Z0-9_]*(\[\d+\])*)*$/;
const RELATIVE_DATE_RE = /^(?:today|[+-](?:[1-9]\d{0,3}|0)[dmy])$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BFF_ENDPOINT_RE = /^bff:\/sdk\/[a-zA-Z0-9/_-]+$/;

/**
 * Checks whether a URL string is an HTTPS origin without path, query, or hash.
 * @param {string} value
 */
function isHttpsOrigin(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.origin === value;
  } catch {
    return false;
  }
}

/** @param {string} value */
function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validates that a regex pattern compiles in JS without flags, passes ReDoS
 * checks, and stays within the portable subset shared with `java.util.regex`.
 * @param {string} pattern
 * @returns {string | null}
 */
export function portableRegexProblem(pattern) {
  // Syntax scan first: newer engines accept some non-portable forms (e.g. (?i:...)),
  // so the specific reason must not depend on the Node version.
  const syntax = portabilitySyntaxProblem(pattern);
  if (syntax) return syntax;
  try {
    new RegExp(pattern);
  } catch {
    return "Pattern must be a valid regular expression";
  }
  if (hasNestedQuantifiers(pattern)) {
    return "Pattern must not contain nested or stacked quantifiers";
  }
  return null;
}

/** @param {string} pattern @returns {string | null} */
function portabilitySyntaxProblem(pattern) {
  let inCharClass = false;
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === "\\") {
      const next = pattern[i + 1];
      if (next === "p" || next === "P")
        return "Unicode property escapes (\\p/\\P) are not portable";
      if (next === "u" && pattern[i + 2] === "{")
        return "Extended \\u{...} escapes are not portable";
      if (next === "k" && pattern[i + 2] === "<")
        return "Named backreferences (\\k<...>) are not portable";
      if (!inCharClass && next !== undefined && next >= "1" && next <= "9") {
        return "Numeric backreferences are not portable";
      }
      i += 1;
      continue;
    }
    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      else if (ch === "[") {
        return "Unescaped '[' inside a character class is not portable; write \\[";
      }
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      continue;
    }
    if (ch === "(" && pattern[i + 1] === "?") {
      const rest = pattern.slice(i + 2);
      if (rest.startsWith("<=") || rest.startsWith("<!")) {
        return "Lookbehind assertions are not portable";
      }
      if (rest.startsWith("<")) {
        return "Named capturing groups are not portable";
      }
      if (/^[imsux-]+[:)]/i.test(rest)) {
        return "Inline regex flags are not portable";
      }
    }
  }
  return null;
}

export const textRefSchema = z.strictObject({
  key: z.string().min(3).max(120).regex(MESSAGE_KEY_RE, "Invalid message key format"),
  en: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine(
      (value) => latinScript.test(value) && !controlChars.test(value),
      "English text must use Latin script without control characters",
    ),
});

/** @typedef {z.infer<typeof textRefSchema>} TextRef */

const idSchema = z.string().min(1).max(64).regex(ID_RE, "Invalid identifier");
const fieldKeySchema = z.string().min(1).max(80).regex(FIELD_KEY_RE, "Invalid field key");
const dotPathSchema = z.string().min(1).max(200).regex(DOT_PATH_RE, "Invalid dot path");
const httpsOriginSchema = z
  .string()
  .min(8)
  .max(256)
  .refine(isHttpsOrigin, "Must be an HTTPS origin");
const httpsUrlSchema = z.string().min(8).max(500).refine(isHttpsUrl, "Must be an HTTPS URL");
const endpointSchema = z
  .string()
  .min(1)
  .max(500)
  .refine(
    (value) => BFF_ENDPOINT_RE.test(value) || isHttpsUrl(value),
    "Endpoint must be a bff:/sdk/... path or an HTTPS URL",
  );

const portableRegexSchema = z
  .string()
  .min(1)
  .max(200)
  .superRefine((pattern, ctx) => {
    const problem = portableRegexProblem(pattern);
    if (problem) {
      ctx.addIssue({ code: "custom", message: problem });
    }
  });

const dateBoundSchema = z
  .string()
  .min(3)
  .max(20)
  .refine(
    (value) => ISO_DATE_RE.test(value) || RELATIVE_DATE_RE.test(value),
    "Date bound must be YYYY-MM-DD or relative (today, ±Nd, ±Nm, ±Ny)",
  );

// --- Conditions (depth <= 3, unrolled for strict JSON Schema parity) ---

const optionFlagSchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-zA-Z][a-zA-Z0-9_.-]*$/, "Invalid option flag");

const scalarValueSchema = z.union([z.string().max(200), z.number(), z.boolean()]);

const conditionLeafSchema = z.union([
  z.strictObject({
    field: fieldKeySchema,
    op: z.enum(["empty", "notEmpty"]),
  }),
  z.strictObject({
    field: fieldKeySchema,
    op: z.enum(["eq", "ne", "gt", "lt"]),
    value: scalarValueSchema,
  }),
  z.strictObject({
    field: fieldKeySchema,
    op: z.enum(["in", "notIn"]),
    value: z.array(scalarValueSchema).min(1).max(50),
  }),
  // True when a selected option of `field` carries the flag (client publishes `<field>#flags`).
  z.strictObject({
    field: fieldKeySchema,
    op: z.literal("hasFlag"),
    value: optionFlagSchema,
  }),
]);

const conditionD1Schema = z.union([
  conditionLeafSchema,
  z.strictObject({ all: z.array(conditionLeafSchema).min(1).max(20) }),
  z.strictObject({ any: z.array(conditionLeafSchema).min(1).max(20) }),
]);

const conditionD2Schema = z.union([
  conditionLeafSchema,
  z.strictObject({ all: z.array(conditionD1Schema).min(1).max(20) }),
  z.strictObject({ any: z.array(conditionD1Schema).min(1).max(20) }),
]);

export const conditionSchema = z.union([
  conditionLeafSchema,
  z.strictObject({ all: z.array(conditionD2Schema).min(1).max(20) }),
  z.strictObject({ any: z.array(conditionD2Schema).min(1).max(20) }),
]);

/** @typedef {z.infer<typeof conditionSchema>} Condition */

// --- Rules ---

export const ruleSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("required"), message: textRefSchema }),
  z.strictObject({
    type: z.literal("minLength"),
    min: z.number().int().min(0).max(5000),
    message: textRefSchema,
  }),
  z.strictObject({
    type: z.literal("maxLength"),
    max: z.number().int().min(1).max(5000),
    message: textRefSchema,
  }),
  z.strictObject({
    type: z.literal("pattern"),
    pattern: portableRegexSchema,
    message: textRefSchema,
  }),
  z.strictObject({ type: z.literal("min"), min: z.number(), message: textRefSchema }),
  z.strictObject({ type: z.literal("max"), max: z.number(), message: textRefSchema }),
  z.strictObject({ type: z.literal("dateMin"), date: dateBoundSchema, message: textRefSchema }),
  z.strictObject({ type: z.literal("dateMax"), date: dateBoundSchema, message: textRefSchema }),
  z.strictObject({
    type: z.literal("timeNotPastIfToday"),
    dateField: fieldKeySchema,
    message: textRefSchema,
  }),
  z.strictObject({
    type: z.literal("timeNotFutureIfToday"),
    dateField: fieldKeySchema,
    message: textRefSchema,
  }),
  z.strictObject({ type: z.literal("mobileIN"), message: textRefSchema }),
  z.strictObject({ type: z.literal("email"), message: textRefSchema }),
  z.strictObject({ type: z.literal("pincode"), message: textRefSchema }),
  z.strictObject({ type: z.literal("pan"), message: textRefSchema }),
  z.strictObject({ type: z.literal("aadhaar"), message: textRefSchema }),
  z.strictObject({ type: z.literal("ifsc"), message: textRefSchema }),
  z.strictObject({ type: z.literal("latinOnly"), message: textRefSchema }),
  z.strictObject({
    type: z.literal("equalsField"),
    field: fieldKeySchema,
    message: textRefSchema,
  }),
  z.strictObject({
    type: z.literal("fileCount"),
    min: z.number().int().min(0).max(20).optional(),
    max: z.number().int().min(1).max(20).optional(),
    message: textRefSchema,
  }),
  z.strictObject({
    type: z.literal("fileSize"),
    maxBytes: z.number().int().min(1).max(52428800),
    message: textRefSchema,
  }),
  z.strictObject({
    type: z.literal("fileMime"),
    mimeTypes: z.array(z.string().min(3).max(100)).min(1).max(20),
    message: textRefSchema,
  }),
  z.strictObject({
    type: z.literal("faceRequired"),
    minFaces: z.number().int().min(1).max(5).optional(),
    maxFaces: z.number().int().min(1).max(5).optional(),
    message: textRefSchema,
  }),
  z.strictObject({ type: z.literal("livenessRequired"), message: textRefSchema }),
]);

/** @typedef {z.infer<typeof ruleSchema>} ValidationRule */

// --- CaptureRequest (§5.2) ---

export const captureRequestSchema = z
  .strictObject({
    mode: z.enum(["PHOTO", "SELFIE", "LIVENESS", "BARCODE", "OCR", "DOCUMENT"]),
    lens: z.enum(["BACK", "FRONT"]).optional(),
    overlay: z.enum(["NONE", "RECT", "ID_CARD", "A4", "OVAL"]).optional(),
    instructions: textRefSchema.optional(),
    sampleImageUrl: httpsUrlSchema.optional(),
    allowGallery: z.boolean().optional(),
    count: z
      .strictObject({
        min: z.number().int().min(1).max(20),
        max: z.number().int().min(1).max(20),
      })
      .optional(),
    flash: z.enum(["AUTO", "ON", "OFF"]).optional(),
    compression: z
      .strictObject({
        maxDimension: z.number().int().min(256).max(8192),
        quality: z.number().int().min(10).max(100),
        maxBytes: z.number().int().min(10240).max(20971520),
      })
      .optional(),
    stamp: z
      .strictObject({
        dateTime: z.boolean().optional(),
        latLong: z.boolean().optional(),
        address: z.boolean().optional(),
      })
      .optional(),
    face: z
      .strictObject({
        minSizeRatio: z.number().min(0.05).max(0.95).optional(),
        maxSizeRatio: z.number().min(0.1).max(1.0).optional(),
        maxEulerY: z.number().min(1).max(45).optional(),
        maxEulerZ: z.number().min(1).max(45).optional(),
        minEyeOpenProb: z.number().min(0).max(1).optional(),
        minBrightness: z.number().min(0).max(255).optional(),
        maxBrightness: z.number().min(0).max(255).optional(),
        minLaplacianVariance: z.number().min(0).max(10000).optional(),
        stableHoldMs: z.number().int().min(0).max(5000).optional(),
      })
      .optional(),
    liveness: z
      .strictObject({
        challenges: z
          .array(z.enum(["BLINK", "SMILE", "TURN_LEFT", "TURN_RIGHT"]))
          .min(1)
          .max(4)
          .optional(),
        challengeCount: z.number().int().min(1).max(4).optional(),
        smileThreshold: z.number().min(0.1).max(1.0).optional(),
        yawThreshold: z.number().min(5).max(45).optional(),
        timeoutMs: z.number().int().min(1000).max(60000).optional(),
        maxAttempts: z.number().int().min(1).max(10).optional(),
      })
      .optional(),
    scan: z
      .strictObject({
        formats: z
          .array(
            z.enum([
              "QR",
              "AZTEC",
              "CODE_128",
              "CODE_39",
              "EAN_13",
              "EAN_8",
              "PDF_417",
              "DATA_MATRIX",
              "ALL",
            ]),
          )
          .min(1)
          .max(10)
          .optional(),
        parser: z.enum(["raw", "panQr", "upiQr"]).optional(),
        continuous: z.boolean().optional(),
      })
      .optional(),
    ocr: z
      .strictObject({
        extractor: z.enum(["pan", "regex"]).optional(),
        pattern: portableRegexSchema.optional(),
        live: z.boolean().optional(),
      })
      .optional(),
    document: z
      .strictObject({
        allowMlKitScanner: z.boolean().optional(),
      })
      .optional(),
  })
  .superRefine((cap, ctx) => {
    if (cap.count && cap.count.min > cap.count.max) {
      ctx.addIssue({
        code: "custom",
        path: ["count", "min"],
        message: "count.min cannot exceed count.max",
      });
    }
    if (
      cap.face?.minSizeRatio !== undefined &&
      cap.face?.maxSizeRatio !== undefined &&
      cap.face.minSizeRatio > cap.face.maxSizeRatio
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["face", "minSizeRatio"],
        message: "minSizeRatio cannot exceed maxSizeRatio",
      });
    }
    if (
      cap.face?.minBrightness !== undefined &&
      cap.face?.maxBrightness !== undefined &&
      cap.face.minBrightness > cap.face.maxBrightness
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["face", "minBrightness"],
        message: "minBrightness cannot exceed maxBrightness",
      });
    }
  });

// --- Field (§4.3) ---

export const FIELD_TYPES = /** @type {const} */ ([
  "text",
  "multiline",
  "number",
  "amount",
  "mobile",
  "email",
  "pan",
  "aadhaar",
  "pincode",
  "ifsc",
  "select",
  "searchableSelect",
  "multiselect",
  "radio",
  "checkbox",
  "consent",
  "toggle",
  "date",
  "time",
  "addressBlock",
  "photo",
  "document",
  "barcode",
  "ocr",
  "locationStamp",
  "sectionHeader",
  "infoBanner",
  "divider",
]);

const staticOptionSchema = z.strictObject({
  value: z.string().min(1).max(100),
  label: textRefSchema,
  flags: z.array(optionFlagSchema).min(1).max(10).optional(),
});

const dynamicOptionsSchema = z.strictObject({
  source: z.string().min(1).max(80),
  parentField: fieldKeySchema.optional(),
  searchable: z.boolean().optional(),
});

const addressPartSchema = z.strictObject({
  payloadKey: fieldKeySchema,
  label: textRefSchema,
  required: z.boolean(),
  requiredIf: conditionSchema.optional(),
  rules: z.array(ruleSchema).max(20).optional(),
});

export const fieldSchema = z
  .strictObject({
    key: fieldKeySchema,
    type: z.enum(FIELD_TYPES),
    label: textRefSchema.optional(),
    placeholder: textRefSchema.optional(),
    help: textRefSchema.optional(),
    default: z
      .union([z.string().max(500), z.number(), z.boolean(), z.array(z.string().max(100)).max(50)])
      .optional(),
    prefill: z.string().min(1).max(120).optional(),
    required: z.boolean().optional(),
    disabled: z.boolean().optional(),
    visibleIf: conditionSchema.optional(),
    enabledIf: conditionSchema.optional(),
    requiredIf: conditionSchema.optional(),
    rules: z.array(ruleSchema).max(20).optional(),
    layout: z
      .strictObject({
        row: z.number().int().min(1).max(100).optional(),
        weight: z.number().min(0.1).max(1).optional(),
      })
      .optional(),
    options: z
      .union([z.array(staticOptionSchema).min(1).max(200), dynamicOptionsSchema])
      .optional(),
    payloadKey: fieldKeySchema.optional(),
    sensitive: z.boolean().optional(),
    capture: captureRequestSchema.optional(),
    addressConfig: z
      .strictObject({
        allowNearbyPlaces: z.boolean().optional(),
        allowPincodeLookup: z.boolean().optional(),
        allowManual: z.boolean().optional(),
        nearbySource: z.string().min(1).max(80).optional(),
        sourcePayloadKey: fieldKeySchema.optional(),
        parts: z
          .strictObject({
            line: addressPartSchema.optional(),
            pincode: addressPartSchema.optional(),
            city: addressPartSchema.optional(),
            subDistrict: addressPartSchema.optional(),
            district: addressPartSchema.optional(),
            state: addressPartSchema.optional(),
          })
          .optional(),
      })
      .optional(),
    locationConfig: z
      .strictObject({
        blockMock: z.boolean().optional(),
        requirePrecise: z.boolean().optional(),
        maxAgeMs: z.number().int().min(0).max(300000).optional(),
        timeoutMs: z.number().int().min(1000).max(60000).optional(),
        disclosure: textRefSchema.optional(),
      })
      .optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type !== "divider" && field.type !== "locationStamp" && !field.label) {
      ctx.addIssue({
        code: "custom",
        path: ["label"],
        message: `Field ${field.key} of type ${field.type} requires a label`,
      });
    }
    if (Array.isArray(field.options)) {
      const seen = new Set();
      field.options.forEach((opt, idx) => {
        if (seen.has(opt.value)) {
          ctx.addIssue({
            code: "custom",
            path: ["options", idx, "value"],
            message: `Duplicate option value ${opt.value}`,
          });
        }
        seen.add(opt.value);
      });
    }
  });

/** @typedef {z.infer<typeof fieldSchema>} FormField */

// --- Transforms & Submit Targets ---

const DATE_PATTERN_RE = /^(?:yyyy|MM|dd|HH|mm|ss|[-/: T])+$/;

export const transformSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("wrapArray") }),
  z.strictObject({ type: z.literal("join"), sep: z.string().max(16) }),
  z.strictObject({ type: z.literal("split"), sep: z.string().min(1).max(16) }),
  z.strictObject({ type: z.literal("toNumber") }),
  z.strictObject({ type: z.literal("toString") }),
  z.strictObject({ type: z.literal("trim") }),
  z.strictObject({ type: z.literal("upper") }),
  z.strictObject({ type: z.literal("lower") }),
  z.strictObject({
    type: z.literal("dateFormat"),
    pattern: z.string().min(2).max(32).regex(DATE_PATTERN_RE, "Invalid dateFormat pattern"),
  }),
  z.strictObject({ type: z.literal("constant"), value: scalarValueSchema }),
]);

/** @typedef {z.infer<typeof transformSchema>} FieldTransform */

// Values the client computes at submit time (flat wire). The server never recomputes them.
const computedFieldSchema = z.discriminatedUnion("kind", [
  // Haversine km (3 decimals) between two points; a point is a locationStamp value or a "lat,lng" string.
  z.strictObject({
    payloadKey: fieldKeySchema,
    kind: z.literal("distanceKm"),
    from: fieldKeySchema,
    to: fieldKeySchema,
    fallback: z.string().max(40).optional(),
  }),
  // Reverse-geocoded address line of a point (on-device geocoder).
  z.strictObject({
    payloadKey: fieldKeySchema,
    kind: z.literal("address"),
    from: fieldKeySchema,
    fallback: z.string().max(40).optional(),
  }),
  // Visible, non-empty field values joined by `sep` (e.g. reason + ":" + remarks).
  z.strictObject({
    payloadKey: fieldKeySchema,
    kind: z.literal("joinFields"),
    fields: z.array(fieldKeySchema).min(1).max(5),
    sep: z.string().max(16),
  }),
]);

/** @typedef {z.infer<typeof computedFieldSchema>} ComputedField */

export const submitTargetSchema = z.strictObject({
  endpoint: endpointSchema,
  method: z.enum(["POST", "PUT"]),
  body: z.enum(["json", "multipart"]),
  files: z
    .strictObject({
      mode: z.enum(["uploadFirst", "inline"]),
      uploadEndpoint: endpointSchema.optional(),
      fileField: z.string().min(1).max(64),
      resultPath: dotPathSchema.optional(),
      fileNamePattern: z.string().min(1).max(120).optional(),
    })
    .optional(),
  staticFields: z.record(fieldKeySchema, scalarValueSchema).optional(),
  transforms: z.record(fieldKeySchema, z.array(transformSchema).min(1).max(10)).optional(),
  computed: z.array(computedFieldSchema).min(1).max(10).optional(),
  success: z.strictObject({
    httpStatus: z.union([
      z.literal("2xx"),
      z.array(z.number().int().min(100).max(599)).min(1).max(10),
    ]),
    jsonPath: dotPathSchema.optional(),
    equals: scalarValueSchema.optional(),
  }),
  messagePath: dotPathSchema.optional(),
  referencePath: dotPathSchema.optional(),
  nextStepPath: dotPathSchema.optional(),
  // "flat" (default): sfrta-style flat JSON/multipart. "bff": Rudra BFF {journeyVersion, values, files} + raw-byte upload.
  wire: z.enum(["flat", "bff"]).optional(),
  sessionExpired: z
    .strictObject({
      httpStatus: z.array(z.number().int().min(100).max(599)).min(1).max(10),
      htmlBody: z.boolean(),
    })
    .optional(),
});

/** @typedef {z.infer<typeof submitTargetSchema>} SubmitTarget */

// --- Steps (§4.3) ---

const nextBranchSchema = z.strictObject({
  when: conditionSchema.optional(),
  goto: idSchema,
});

export const nextSchema = z.union([
  idSchema,
  z
    .array(nextBranchSchema)
    .min(1)
    .max(20)
    .superRefine((branches, ctx) => {
      branches.forEach((branch, idx) => {
        const isLast = idx === branches.length - 1;
        if (isLast && branch.when !== undefined) {
          ctx.addIssue({
            code: "custom",
            path: [idx, "when"],
            message: "Final next branch must be an unconditional default (omit when)",
          });
        }
        if (!isLast && branch.when === undefined) {
          ctx.addIssue({
            code: "custom",
            path: [idx, "when"],
            message: "Non-final next branches must specify a when condition",
          });
        }
      });
    }),
]);

export const formStepSchema = z.strictObject({
  id: idSchema,
  kind: z.literal("form"),
  title: textRefSchema,
  group: textRefSchema.optional(),
  pages: z
    .array(
      z.strictObject({
        id: idSchema,
        title: textRefSchema.optional(),
        fields: z.array(fieldSchema).min(1).max(80),
      }),
    )
    .min(1)
    .max(20)
    .superRefine((pages, ctx) => {
      const total = pages.reduce((sum, p) => sum + p.fields.length, 0);
      if (total > 80) {
        ctx.addIssue({
          code: "custom",
          message: `Form step has ${total} fields; maximum is 80 per step`,
        });
      }
    }),
  next: nextSchema,
});

export const stepSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    id: idSchema,
    kind: z.literal("capture"),
    title: textRefSchema,
    group: textRefSchema.optional(),
    capture: captureRequestSchema,
    outputKey: fieldKeySchema.optional(),
    required: z.boolean(),
    requiredIf: conditionSchema.optional(),
    next: nextSchema,
  }),
  z.strictObject({
    id: idSchema,
    kind: z.literal("choice"),
    title: textRefSchema,
    subtitle: textRefSchema.optional(),
    group: textRefSchema.optional(),
    outputKey: fieldKeySchema.optional(),
    options: z
      .array(
        z
          .strictObject({
            value: z.string().min(1).max(80),
            label: textRefSchema,
            description: textRefSchema.optional(),
            icon: z.string().min(1).max(64).optional(),
            goto: idSchema.optional(),
            hostAction: z.string().min(1).max(64).optional(),
          })
          .superRefine((opt, ctx) => {
            const hasGoto = opt.goto !== undefined;
            const hasHost = opt.hostAction !== undefined;
            if (hasGoto === hasHost) {
              ctx.addIssue({
                code: "custom",
                message: "Choice option must specify exactly one of goto or hostAction",
              });
            }
          }),
      )
      .min(1)
      .max(50),
  }),
  formStepSchema,
  z.strictObject({
    id: idSchema,
    kind: z.literal("schedule"),
    title: textRefSchema,
    group: textRefSchema.optional(),
    minDate: dateBoundSchema,
    maxDate: dateBoundSchema.optional(),
    notPastIfToday: z.boolean(),
    durationMinutes: z.number().int().min(1).max(480),
    dateKey: fieldKeySchema.optional(),
    startTimeKey: fieldKeySchema.optional(),
    endTimeKey: fieldKeySchema.optional(),
    detailsRequired: z.boolean().optional(),
    remarksRequired: z.boolean(),
    remarksRequiredIf: conditionSchema.optional(),
    remarksRules: z.array(ruleSchema).max(10).optional(),
    next: nextSchema,
  }),
  z.strictObject({
    id: idSchema,
    kind: z.literal("review"),
    title: textRefSchema,
    group: textRefSchema.optional(),
    editableSteps: z.array(idSchema).max(50).optional(),
    next: nextSchema,
  }),
  z.strictObject({
    id: idSchema,
    kind: z.literal("submit"),
    title: textRefSchema,
    group: textRefSchema.optional(),
    targetId: idSchema,
    next: nextSchema,
  }),
  z.strictObject({
    id: idSchema,
    kind: z.literal("result"),
    title: textRefSchema,
    group: textRefSchema.optional(),
    messageSource: z.enum(["serverOrDefault", "serverOnly", "defaultOnly"]),
    defaultMessage: textRefSchema,
    actions: z
      .array(
        z
          .strictObject({
            label: textRefSchema,
            kind: z.enum(["done", "hostAction", "goto"]),
            hostAction: z.string().min(1).max(64).optional(),
            goto: idSchema.optional(),
          })
          .superRefine((act, ctx) => {
            if (act.kind === "hostAction" && !act.hostAction) {
              ctx.addIssue({
                code: "custom",
                path: ["hostAction"],
                message: "hostAction required",
              });
            }
            if (act.kind === "goto" && !act.goto) {
              ctx.addIssue({ code: "custom", path: ["goto"], message: "goto required" });
            }
          }),
      )
      .min(1)
      .max(10),
  }),
  z.strictObject({
    id: idSchema,
    kind: z.literal("hostAction"),
    title: textRefSchema.optional(),
    group: textRefSchema.optional(),
    actionId: z.string().min(1).max(64),
    returnKeys: z.array(fieldKeySchema).max(80),
  }),
]);

/** @typedef {z.infer<typeof stepSchema>} JourneyStep */

/**
 * Collects all field keys referenced inside a condition tree.
 * @param {Condition | undefined} cond
 * @param {string[]} out
 */
function collectConditionFields(cond, out) {
  if (!cond) return;
  if ("all" in cond) {
    for (const child of cond.all) collectConditionFields(child, out);
  } else if ("any" in cond) {
    for (const child of cond.any) collectConditionFields(child, out);
  } else {
    out.push(cond.field);
  }
}

/**
 * Returns outgoing target step ids from a step.
 * @param {JourneyStep} step
 * @returns {string[]}
 */
function stepTransitions(step) {
  if (step.kind === "choice") {
    return step.options.flatMap((o) => (o.goto ? [o.goto] : []));
  }
  if (step.kind === "result") {
    return step.actions.flatMap((a) => (a.goto ? [a.goto] : []));
  }
  if (step.kind === "hostAction") {
    return [];
  }
  if (typeof step.next === "string") {
    return [step.next];
  }
  return step.next.map((b) => b.goto);
}

/**
 * @param {JourneyStep[]} steps
 * @param {string} startStep
 */
function reachableStepIds(steps, startStep) {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const visited = new Set();
  const queue = [];
  if (byId.has(startStep)) queue.push(startStep);
  while (queue.length > 0) {
    const id = /** @type {string} */ (queue.shift());
    if (visited.has(id)) continue;
    visited.add(id);
    const step = byId.get(id);
    if (!step) continue;
    for (const nextId of stepTransitions(step)) {
      if (byId.has(nextId) && !visited.has(nextId)) {
        queue.push(nextId);
      }
    }
  }
  return visited;
}

// --- Journey Schema ---

export const journeySchema = z
  .strictObject({
    kind: z.literal("journey"),
    schemaVersion: z.literal(1),
    id: idSchema,
    version: z.number().int().min(1).max(1000000),
    minSdkVersion: z.string().max(40).regex(SEMVER_RE, "minSdkVersion must be semver"),
    title: textRefSchema,
    entry: z.strictObject({
      title: textRefSchema,
      purpose: textRefSchema,
      estimate: textRefSchema.optional(),
    }),
    allowedOrigins: z.array(httpsOriginSchema).max(20),
    offline: z.strictObject({
      drafts: z.boolean(),
      queue: z.boolean(),
      maxAgeHours: z.number().int().min(1).max(720),
    }),
    prefill: z.record(fieldKeySchema, z.string().min(1).max(120)).optional(),
    submitTargets: z.record(idSchema, submitTargetSchema),
    steps: z.array(stepSchema).min(1).max(50),
    startStep: idSchema,
  })
  .superRefine((journey, ctx) => {
    const stepMap = new Map();
    const knownKeys = new Set(Object.keys(journey.prefill ?? {}));
    const formFieldKeys = new Set();

    // 1. Unique step ids + collect known value keys
    journey.steps.forEach((step, sIdx) => {
      if (stepMap.has(step.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", sIdx, "id"],
          message: `Duplicate step id: ${step.id}`,
        });
      }
      stepMap.set(step.id, step);

      if (step.kind === "capture") {
        knownKeys.add(step.outputKey ?? step.id);
      } else if (step.kind === "choice" && step.outputKey) {
        knownKeys.add(step.outputKey);
      } else if (step.kind === "schedule") {
        knownKeys.add(step.dateKey ?? "schedule");
        knownKeys.add(step.startTimeKey ?? "startTime");
        knownKeys.add(step.endTimeKey ?? "endTime");
        knownKeys.add("remarks");
        knownKeys.add("details");
      } else if (step.kind === "form") {
        step.pages.forEach((page, pIdx) => {
          page.fields.forEach((field, fIdx) => {
            if (formFieldKeys.has(field.key)) {
              ctx.addIssue({
                code: "custom",
                path: ["steps", sIdx, "pages", pIdx, "fields", fIdx, "key"],
                message: `Duplicate field key: ${field.key}`,
              });
            }
            formFieldKeys.add(field.key);
            knownKeys.add(field.key);
          });
        });
      }
    });

    // 2. startStep exists
    if (!stepMap.has(journey.startStep)) {
      ctx.addIssue({
        code: "custom",
        path: ["startStep"],
        message: `startStep ${journey.startStep} does not exist`,
      });
    }

    // 3. Allowed origins check for submitTargets
    const originSet = new Set(journey.allowedOrigins);
    for (const [targetId, target] of Object.entries(journey.submitTargets)) {
      if (target.endpoint.startsWith("https://")) {
        const origin = new URL(target.endpoint).origin;
        if (!originSet.has(origin)) {
          ctx.addIssue({
            code: "custom",
            path: ["submitTargets", targetId, "endpoint"],
            message: `Endpoint origin ${origin} is not in allowedOrigins`,
          });
        }
      }
      if (target.files?.uploadEndpoint?.startsWith("https://")) {
        const origin = new URL(target.files.uploadEndpoint).origin;
        if (!originSet.has(origin)) {
          ctx.addIssue({
            code: "custom",
            path: ["submitTargets", targetId, "files", "uploadEndpoint"],
            message: `Upload endpoint origin ${origin} is not in allowedOrigins`,
          });
        }
      }
    }

    for (const [targetId, target] of Object.entries(journey.submitTargets)) {
      (target.computed ?? []).forEach((c, cIdx) => {
        const refs =
          c.kind === "joinFields" ? c.fields : c.kind === "address" ? [c.from] : [c.from, c.to];
        for (const ref of refs) {
          if (!knownKeys.has(ref)) {
            ctx.addIssue({
              code: "custom",
              path: ["submitTargets", targetId, "computed", cIdx],
              message: `Computed field references unknown field: ${ref}`,
            });
          }
        }
      });
    }

    // 4. Step references, conditions, rules, targets
    journey.steps.forEach((step, sIdx) => {
      if (step.kind === "submit" && !(step.targetId in journey.submitTargets)) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", sIdx, "targetId"],
          message: `Unknown submit targetId: ${step.targetId}`,
        });
      }
      if (step.kind === "review" && step.editableSteps) {
        step.editableSteps.forEach((targetStepId, eIdx) => {
          if (!stepMap.has(targetStepId)) {
            ctx.addIssue({
              code: "custom",
              path: ["steps", sIdx, "editableSteps", eIdx],
              message: `Unknown editable step id: ${targetStepId}`,
            });
          }
        });
      }

      if (step.kind === "choice") {
        step.options.forEach((opt, oIdx) => {
          if (opt.goto && !stepMap.has(opt.goto)) {
            ctx.addIssue({
              code: "custom",
              path: ["steps", sIdx, "options", oIdx, "goto"],
              message: `Unknown goto step id: ${opt.goto}`,
            });
          }
        });
      } else if (step.kind === "result") {
        step.actions.forEach((act, aIdx) => {
          if (act.goto && !stepMap.has(act.goto)) {
            ctx.addIssue({
              code: "custom",
              path: ["steps", sIdx, "actions", aIdx, "goto"],
              message: `Unknown goto step id: ${act.goto}`,
            });
          }
        });
      } else if (step.kind !== "hostAction") {
        if (typeof step.next === "string") {
          if (!stepMap.has(step.next)) {
            ctx.addIssue({
              code: "custom",
              path: ["steps", sIdx, "next"],
              message: `Unknown next step id: ${step.next}`,
            });
          }
        } else {
          step.next.forEach((branch, bIdx) => {
            if (!stepMap.has(branch.goto)) {
              ctx.addIssue({
                code: "custom",
                path: ["steps", sIdx, "next", bIdx, "goto"],
                message: `Unknown next goto step id: ${branch.goto}`,
              });
            }
            const refs = [];
            collectConditionFields(branch.when, refs);
            for (const ref of refs) {
              if (!knownKeys.has(ref)) {
                ctx.addIssue({
                  code: "custom",
                  path: ["steps", sIdx, "next", bIdx, "when"],
                  message: `Condition references unknown field: ${ref}`,
                });
              }
            }
          });
        }
      }

      if (step.kind === "capture" && step.requiredIf) {
        const refs = [];
        collectConditionFields(step.requiredIf, refs);
        for (const ref of refs) {
          if (!knownKeys.has(ref)) {
            ctx.addIssue({
              code: "custom",
              path: ["steps", sIdx, "requiredIf"],
              message: `Condition references unknown field: ${ref}`,
            });
          }
        }
      }

      if (step.kind === "schedule" && step.remarksRequiredIf) {
        const refs = [];
        collectConditionFields(step.remarksRequiredIf, refs);
        for (const ref of refs) {
          if (!knownKeys.has(ref)) {
            ctx.addIssue({
              code: "custom",
              path: ["steps", sIdx, "remarksRequiredIf"],
              message: `Condition references unknown field: ${ref}`,
            });
          }
        }
      }

      if (step.kind === "form") {
        step.pages.forEach((page, pIdx) => {
          page.fields.forEach((field, fIdx) => {
            const condRefs = [];
            collectConditionFields(field.visibleIf, condRefs);
            collectConditionFields(field.enabledIf, condRefs);
            collectConditionFields(field.requiredIf, condRefs);
            for (const ref of condRefs) {
              if (!knownKeys.has(ref)) {
                ctx.addIssue({
                  code: "custom",
                  path: ["steps", sIdx, "pages", pIdx, "fields", fIdx],
                  message: `Condition references unknown field: ${ref}`,
                });
              }
            }
            if (field.options && !Array.isArray(field.options) && field.options.parentField) {
              if (!knownKeys.has(field.options.parentField)) {
                ctx.addIssue({
                  code: "custom",
                  path: ["steps", sIdx, "pages", pIdx, "fields", fIdx, "options", "parentField"],
                  message: `parentField references unknown field: ${field.options.parentField}`,
                });
              }
            }
            if (field.addressConfig?.parts) {
              for (const [partName, partSpec] of Object.entries(field.addressConfig.parts)) {
                if (!partSpec) continue;
                const partRefs = [];
                collectConditionFields(partSpec.requiredIf, partRefs);
                for (const ref of partRefs) {
                  if (!knownKeys.has(ref)) {
                    ctx.addIssue({
                      code: "custom",
                      path: [
                        "steps",
                        sIdx,
                        "pages",
                        pIdx,
                        "fields",
                        fIdx,
                        "addressConfig",
                        "parts",
                        partName,
                      ],
                      message: `Condition references unknown field: ${ref}`,
                    });
                  }
                }
                partSpec.rules?.forEach((rule, rIdx) => {
                  if (rule.type === "equalsField" && !knownKeys.has(rule.field)) {
                    ctx.addIssue({
                      code: "custom",
                      path: [
                        "steps",
                        sIdx,
                        "pages",
                        pIdx,
                        "fields",
                        fIdx,
                        "addressConfig",
                        "parts",
                        partName,
                        "rules",
                        rIdx,
                        "field",
                      ],
                      message: `equalsField references unknown field: ${rule.field}`,
                    });
                  }
                  if (
                    (rule.type === "timeNotPastIfToday" || rule.type === "timeNotFutureIfToday") &&
                    !knownKeys.has(rule.dateField)
                  ) {
                    ctx.addIssue({
                      code: "custom",
                      path: [
                        "steps",
                        sIdx,
                        "pages",
                        pIdx,
                        "fields",
                        fIdx,
                        "addressConfig",
                        "parts",
                        partName,
                        "rules",
                        rIdx,
                        "dateField",
                      ],
                      message: `${rule.type} references unknown field: ${rule.dateField}`,
                    });
                  }
                });
              }
            }
            field.rules?.forEach((rule, rIdx) => {
              if (rule.type === "equalsField" && !knownKeys.has(rule.field)) {
                ctx.addIssue({
                  code: "custom",
                  path: ["steps", sIdx, "pages", pIdx, "fields", fIdx, "rules", rIdx, "field"],
                  message: `equalsField references unknown field: ${rule.field}`,
                });
              }
              if (
                (rule.type === "timeNotPastIfToday" || rule.type === "timeNotFutureIfToday") &&
                !knownKeys.has(rule.dateField)
              ) {
                ctx.addIssue({
                  code: "custom",
                  path: ["steps", sIdx, "pages", pIdx, "fields", fIdx, "rules", rIdx, "dateField"],
                  message: `${rule.type} references unknown field: ${rule.dateField}`,
                });
              }
            });
          });
        });
      }
    });

    // 5. Reachability from startStep
    const reachable = reachableStepIds(journey.steps, journey.startStep);
    journey.steps.forEach((step, sIdx) => {
      if (!reachable.has(step.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", sIdx, "id"],
          message: `Unreachable step from startStep: ${step.id}`,
        });
      }
    });

    // 6. payloadKey uniqueness per submit step (backward reachability stopping at other submits)
    /** @type {Map<string, string[]>} */
    const reverseEdges = new Map();
    for (const step of journey.steps) {
      for (const to of stepTransitions(step)) {
        const list = reverseEdges.get(to) ?? [];
        list.push(step.id);
        reverseEdges.set(to, list);
      }
    }

    journey.steps.forEach((step, sIdx) => {
      if (step.kind !== "submit") return;
      const upstream = new Set();
      const queue = [...(reverseEdges.get(step.id) ?? [])];
      while (queue.length > 0) {
        const prevId = /** @type {string} */ (queue.shift());
        if (upstream.has(prevId)) continue;
        const prevStep = stepMap.get(prevId);
        if (!prevStep || prevStep.kind === "submit") continue;
        upstream.add(prevId);
        for (const p of reverseEdges.get(prevId) ?? []) {
          if (!upstream.has(p)) queue.push(p);
        }
      }

      const payloadKeys = new Map();
      const target = journey.submitTargets[step.targetId];
      for (const staticKey of Object.keys(target?.staticFields ?? {})) {
        payloadKeys.set(staticKey, `staticFields.${staticKey}`);
      }
      for (const upId of upstream) {
        const upStep = stepMap.get(upId);
        if (!upStep || upStep.kind !== "form") continue;
        for (const page of upStep.pages) {
          for (const field of page.fields) {
            if (
              field.type === "sectionHeader" ||
              field.type === "infoBanner" ||
              field.type === "divider"
            ) {
              continue;
            }
            if (field.type === "addressBlock" && field.addressConfig?.parts) {
              for (const [partName, partSpec] of Object.entries(field.addressConfig.parts)) {
                if (!partSpec) continue;
                if (payloadKeys.has(partSpec.payloadKey)) {
                  ctx.addIssue({
                    code: "custom",
                    path: ["steps", sIdx, "targetId"],
                    message: `Duplicate payloadKey "${partSpec.payloadKey}" for submit step ${step.id} (collides with ${payloadKeys.get(partSpec.payloadKey)})`,
                  });
                } else {
                  payloadKeys.set(partSpec.payloadKey, `${upId}.${field.key}.${partName}`);
                }
              }
              if (field.addressConfig.sourcePayloadKey) {
                const spk = field.addressConfig.sourcePayloadKey;
                if (payloadKeys.has(spk)) {
                  ctx.addIssue({
                    code: "custom",
                    path: ["steps", sIdx, "targetId"],
                    message: `Duplicate payloadKey "${spk}" for submit step ${step.id} (collides with ${payloadKeys.get(spk)})`,
                  });
                } else {
                  payloadKeys.set(spk, `${upId}.${field.key}.source`);
                }
              }
              continue;
            }
            const pk = field.payloadKey ?? field.key;
            if (payloadKeys.has(pk)) {
              ctx.addIssue({
                code: "custom",
                path: ["steps", sIdx, "targetId"],
                message: `Duplicate payloadKey "${pk}" for submit step ${step.id} (collides with ${payloadKeys.get(pk)})`,
              });
            } else {
              payloadKeys.set(pk, `${upId}.${field.key}`);
            }
          }
        }
      }
    });
  });

/** @typedef {z.infer<typeof journeySchema>} JourneyConfig */

// --- Brand Schema ---

const hexColorSchema = z.string().regex(HEX_COLOR_RE, "Color must be #RRGGBB");
const hexColorAlphaSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?$/, "Color must be #RRGGBB or #RRGGBBAA");

export const PALETTE_IDS = /** @type {const} */ ([
  "graphite-emerald",
  "emerald-green",
  "petrol-teal",
]);

export const brandColorRolesSchema = z.strictObject({
  primary: hexColorSchema,
  primaryHover: hexColorSchema,
  primaryPressed: hexColorSchema,
  onPrimary: hexColorSchema,
  primarySubtle: hexColorSchema,
  secondary: hexColorSchema,
  onSecondary: hexColorSchema,
  accent: hexColorSchema,
  background: hexColorSchema,
  surface: hexColorSchema,
  surfaceElevated: hexColorSchema,
  surfaceSubtle: hexColorSchema,
  navigation: hexColorSchema,
  navigationText: hexColorSchema,
  navigationActive: hexColorSchema,
  navigationActiveText: hexColorSchema,
  textPrimary: hexColorSchema,
  textSecondary: hexColorSchema,
  textMuted: hexColorSchema,
  border: hexColorSchema,
  borderStrong: hexColorSchema,
  focusRing: hexColorSchema,
  success: hexColorSchema,
  successBg: hexColorSchema,
  warning: hexColorSchema,
  warningBg: hexColorSchema,
  error: hexColorSchema,
  errorBg: hexColorSchema,
  info: hexColorSchema,
  infoBg: hexColorSchema,
  disabledText: hexColorSchema,
  disabledBg: hexColorSchema,
  overlay: hexColorAlphaSchema,
});

/** @typedef {z.infer<typeof brandColorRolesSchema>} BrandColorRoles */

const brandOverridesModeSchema = brandColorRolesSchema.partial();

const bcp47Schema = z
  .string()
  .min(2)
  .max(24)
  .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, "Invalid BCP-47 locale tag");

const fontConfigSchema = z.union([
  z.strictObject({ preset: z.enum(["inter", "ibm-plex-sans", "noto-sans", "system"]) }),
  z.strictObject({
    custom: z.strictObject({
      family: z.string().trim().min(1).max(80),
      files: z
        .array(
          z.strictObject({
            weight: z.union([z.literal(400), z.literal(500), z.literal(600), z.literal(700)]),
            style: z.enum(["normal", "italic"]),
            url: httpsUrlSchema,
            sha256: z.string().regex(/^[0-9a-fA-F]{64}$/, "sha256 must be 64 hex chars"),
          }),
        )
        .min(1)
        .max(16),
    }),
  }),
]);

export const brandSchema = z
  .strictObject({
    kind: z.literal("brand"),
    schemaVersion: z.literal(1),
    key: idSchema,
    palette: z.enum([...PALETTE_IDS, "custom"]).default("graphite-emerald"),
    colors: z
      .strictObject({
        light: brandColorRolesSchema,
        dark: brandColorRolesSchema,
      })
      .optional(),
    overrides: z
      .strictObject({
        light: brandOverridesModeSchema.optional(),
        dark: brandOverridesModeSchema.optional(),
      })
      .optional(),
    appName: textRefSchema,
    logoUrl: httpsUrlSchema,
    radii: z.strictObject({
      xs: z.number().min(0).max(64),
      sm: z.number().min(0).max(64),
      md: z.number().min(0).max(64),
      lg: z.number().min(0).max(64),
      xl: z.number().min(0).max(64),
      pill: z.number().min(0).max(9999),
    }),
    typography: z.strictObject({
      font: fontConfigSchema,
      pageTitle: z.number().min(10).max(64),
      sectionTitle: z.number().min(10).max(48),
      body: z.number().min(10).max(32),
      small: z.number().min(8).max(28),
      caption: z.number().min(8).max(24),
    }),
    locales: z.strictObject({
      default: bcp47Schema,
      enabled: z.array(bcp47Schema).min(1).max(30),
    }),
    // Where a preset's brand colour may fill large areas (owner, 11 Dec 2026). "neutral"
    // (default) keeps backgrounds, surfaces, text, borders and the nav bar neutral; the
    // brand colour stays on controls. Ignored for "custom", which sets every role itself.
    chrome: z
      .strictObject({
        surfaces: z.enum(["neutral", "tinted"]).default("neutral"),
        navigation: z.enum(["neutral", "brand"]).default("neutral"),
      })
      .default({ surfaces: "neutral", navigation: "neutral" }),
  })
  .superRefine((brand, ctx) => {
    if (brand.palette === "custom") {
      if (!brand.colors) {
        ctx.addIssue({
          code: "custom",
          path: ["colors"],
          message: 'colors is required when palette is "custom"',
        });
      }
      if (brand.overrides !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["overrides"],
          message: 'overrides is not allowed when palette is "custom"',
        });
      }
    } else if (brand.colors !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["colors"],
        message: 'colors is only allowed when palette is "custom"',
      });
    }

    const enabledSet = new Set(brand.locales.enabled);
    if (enabledSet.size !== brand.locales.enabled.length) {
      ctx.addIssue({
        code: "custom",
        path: ["locales", "enabled"],
        message: "locales.enabled must not contain duplicates",
      });
    }
    if (!enabledSet.has("en")) {
      ctx.addIssue({
        code: "custom",
        path: ["locales", "enabled"],
        message: 'locales.enabled must include "en"',
      });
    }
    if (!enabledSet.has(brand.locales.default)) {
      ctx.addIssue({
        code: "custom",
        path: ["locales", "default"],
        message: "locales.default must be in locales.enabled",
      });
    }
  });

/** @typedef {z.infer<typeof brandSchema>} BrandConfig */

export const sdkConfigSchema = z.discriminatedUnion("kind", [brandSchema, journeySchema]);

/** @typedef {z.infer<typeof sdkConfigSchema>} SdkConfig */

/**
 * Parses and validates an SDK config (brand or journey).
 * @param {unknown} input
 * @returns {SdkConfig}
 */
export function parseSdkConfig(input) {
  return sdkConfigSchema.parse(input);
}

/**
 * Exports the JSON Schema (Draft 2020-12) for `sdkConfigSchema`.
 */
export function sdkConfigJsonSchema() {
  return z.toJSONSchema(sdkConfigSchema);
}

/**
 * Returns distinct step `group` labels of reachable steps in traversal order.
 * @param {JourneyConfig} journey
 * @returns {TextRef[]}
 */
export function entryGroups(journey) {
  const byId = new Map(journey.steps.map((s) => [s.id, s]));
  const visited = new Set();
  const queue = [journey.startStep];
  const seenGroupKeys = new Set();
  /** @type {TextRef[]} */
  const groups = [];

  while (queue.length > 0) {
    const id = /** @type {string} */ (queue.shift());
    if (visited.has(id)) continue;
    visited.add(id);
    const step = byId.get(id);
    if (!step) continue;
    if (step.group && !seenGroupKeys.has(step.group.key)) {
      seenGroupKeys.add(step.group.key);
      groups.push(step.group);
    }
    for (const nextId of stepTransitions(step)) {
      if (!visited.has(nextId)) queue.push(nextId);
    }
  }
  return groups;
}

/** @param {string} hex */
function relativeLuminance(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * @param {string} bgHex
 * @param {string} fgHex
 */
function contrastRatio(bgHex, fgHex) {
  const l1 = relativeLuminance(bgHex);
  const l2 = relativeLuminance(fgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** @param {string} key */
function kebabToCamel(key) {
  return key.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
}

/** @param {Record<string, string>} raw */
function camelizePalette(raw) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    out[kebabToCamel(k)] = v;
  }
  return out;
}

/**
 * Resolves the full 33-role color palette for a brand and mode (`"light" | "dark"`),
 * combining the selected palette from `packages/tokens/palettes.json` with `brand.overrides`.
 * @param {BrandConfig} brand
 * @param {"light" | "dark"} mode
 * @returns {BrandColorRoles}
 */
export function resolveBrandColors(brand, mode) {
  if (brand.palette === "custom") {
    if (!brand.colors) {
      throw new Error('Custom palette requires "colors"');
    }
    return brand.colors[mode];
  }
  const paletteId = brand.palette ?? palettesJson.default ?? "graphite-emerald";
  const paletteEntry = palettesJson.palettes[paletteId];
  if (!paletteEntry) {
    throw new Error(`Unknown palette: ${paletteId}`);
  }
  const base = camelizePalette(paletteEntry[mode]);
  const neutral = camelizePalette(palettesJson.neutral[mode]);
  const { navigation, navigationText, ...neutralSurfaces } = neutral;
  const chrome = brand.chrome ?? { surfaces: "neutral", navigation: "neutral" };
  const semantic = camelizePalette(palettesJson.semantic[mode]);
  const overrides = brand.overrides?.[mode] ?? {};
  return /** @type {BrandColorRoles} */ ({
    ...base,
    ...(chrome.surfaces === "neutral" ? neutralSurfaces : {}),
    ...(chrome.navigation === "neutral" ? { navigation, navigationText } : {}),
    ...semantic,
    ...overrides,
  });
}

/**
 * @typedef {{
 *   mode: "light" | "dark",
 *   backgroundRole: string,
 *   foregroundRole: string,
 *   ratio: number,
 *   required: number,
 *   severity: "error" | "warning",
 * }} ContrastIssue
 */

const CONTRAST_CHECKS = /** @type {const} */ ([
  ["primary", "onPrimary", 4.5, "error"],
  ["secondary", "onSecondary", 4.5, "error"],
  ["navigation", "navigationText", 4.5, "error"],
  ["navigationActive", "navigationActiveText", 4.5, "error"],
  ["background", "textPrimary", 4.5, "error"],
  ["surface", "textPrimary", 4.5, "error"],
  ["surfaceSubtle", "textPrimary", 4.5, "error"],
  ["background", "textSecondary", 4.5, "error"],
  ["surface", "textSecondary", 4.5, "error"],
  ["surfaceSubtle", "textSecondary", 4.5, "error"],
  // Selected rows, active tabs and highlights: text there uses textPrimary/textSecondary.
  ["primarySubtle", "textPrimary", 4.5, "error"],
  ["primarySubtle", "textSecondary", 4.5, "error"],
  ["successBg", "success", 4.5, "error"],
  ["warningBg", "warning", 4.5, "error"],
  ["errorBg", "error", 4.5, "error"],
  ["infoBg", "info", 4.5, "error"],
  ["surface", "borderStrong", 3.0, "error"],
  ["background", "textMuted", 4.5, "error"],
  ["surface", "textMuted", 4.5, "error"],
  ["surfaceSubtle", "textMuted", 4.5, "error"],
]);

/**
 * Checks WCAG AA contrast for resolved brand color pairs in light and dark modes.
 * @param {BrandConfig} brand
 * @returns {ContrastIssue[]}
 */
export function contrastIssues(brand) {
  /** @type {ContrastIssue[]} */
  const issues = [];
  for (const mode of /** @type {const} */ (["light", "dark"])) {
    const colors = resolveBrandColors(brand, mode);
    for (const [bgRole, fgRole, required, severity] of CONTRAST_CHECKS) {
      const ratio = Math.round(contrastRatio(colors[bgRole], colors[fgRole]) * 100) / 100;
      if (ratio < required) {
        issues.push({
          mode,
          backgroundRole: bgRole,
          foregroundRole: fgRole,
          ratio,
          required,
          severity,
        });
      }
    }
  }
  return issues;
}

/**
 * Converts camelCase brand color role keys from `sdk_configs` to the
 * kebab-case keys expected by `@rd/ui` / `@rd/tokens`.
 * @param {Record<string, string | undefined>} colors
 * @returns {Record<string, string>}
 */
function toKebabColorMap(colors) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [key, value] of Object.entries(colors)) {
    if (typeof value === "string") {
      out[key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)] = value;
    }
  }
  return out;
}

/**
 * Maps a published `sdk_configs` brand document to the public web brand payload
 * expected by `packages/ui/src/brand.ts` (`refreshBrandConfig`).
 * @param {BrandConfig} brand
 */
export function toPortalBrandConfig(brand) {
  const font =
    "custom" in brand.typography.font ? brand.typography.font.custom : brand.typography.font;
  return {
    palette: brand.palette,
    ...(brand.overrides
      ? {
          overrides: {
            ...(brand.overrides.light ? { light: toKebabColorMap(brand.overrides.light) } : {}),
            ...(brand.overrides.dark ? { dark: toKebabColorMap(brand.overrides.dark) } : {}),
          },
        }
      : {}),
    ...(brand.colors
      ? {
          colors: {
            light: toKebabColorMap(brand.colors.light),
            dark: toKebabColorMap(brand.colors.dark),
          },
        }
      : {}),
    chrome: brand.chrome ?? { surfaces: "neutral", navigation: "neutral" },
    typography: { font },
  };
}

/**
 * Evaluates an HTTP `If-None-Match` header against a strong ETag token.
 * @param {string | undefined} header
 * @param {string} etag
 * @returns {boolean}
 */
export function matchesIfNoneMatch(header, etag) {
  if (!header) return false;
  const normalized = etag.replace(/^"|"$/g, "");
  return header.split(",").some((part) => {
    const token = part.trim().replace(/^W\//, "").replace(/^"|"$/g, "");
    return token === "*" || token === normalized;
  });
}
