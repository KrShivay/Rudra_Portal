export const validationMessages = {
  FIELD_REQUIRED: { en: "Fill in this field", hi: "यह फ़ील्ड भरें" },
  FIELD_MIN_LENGTH: { en: "Enter at least {min} characters", hi: "कम से कम {min} अक्षर डालें" },
  FIELD_MAX_LENGTH: { en: "Enter up to {max} characters", hi: "अधिकतम {max} अक्षर डालें" },
  FIELD_EXACT_LENGTH: { en: "Enter exactly {limit} characters", hi: "ठीक {limit} अक्षर डालें" },
  FIELD_FORMAT: { en: "Check the format and try again", hi: "फ़ॉर्मैट जाँचें और फिर कोशिश करें" },
  FIELD_EMAIL_FORMAT: { en: "Enter a valid email address", hi: "सही ईमेल पता डालें" },
  FIELD_DATE_FORMAT: { en: "Enter a valid date", hi: "सही तारीख डालें" },
  FIELD_OPTION: { en: "Select a valid option", hi: "सही विकल्प चुनें" },
  FIELD_INVALID: { en: "Enter a valid value", hi: "सही जानकारी भरें" },
  FIELD_WRONG_TYPE: {
    en: "Enter a value of the correct type",
    hi: "सही प्रकार की जानकारी डालें",
  },
  FIELD_WHOLE_NUMBER: { en: "Enter a whole number", hi: "पूर्णांक डालें" },
  FIELD_NUMBER: { en: "Enter a number", hi: "संख्या डालें" },
  FIELD_TEXT: { en: "Enter text", hi: "टेक्स्ट डालें" },
  FIELD_NUMBER_MIN: { en: "Enter {limit} or more", hi: "{limit} या उससे ज़्यादा डालें" },
  FIELD_NUMBER_MAX: { en: "Enter {limit} or less", hi: "{limit} या उससे कम डालें" },
  FIELD_NUMBER_ABOVE: { en: "Enter more than {limit}", hi: "{limit} से ज़्यादा डालें" },
  FIELD_NUMBER_BELOW: { en: "Enter less than {limit}", hi: "{limit} से कम डालें" },
};

/** @typedef {"en" | "hi"} Language */
/** @typedef {keyof typeof validationMessages} MessageKey */
/** @typedef {{
 * code: string, path: readonly PropertyKey[], message?: string, missing?: unknown, input?: unknown,
 * expected?: unknown, format?: unknown, discriminator?: unknown, origin?: unknown,
 * minimum?: unknown, maximum?: unknown, exact?: unknown, inclusive?: unknown
 * }} Issue */
/** @typedef {{keyword: string, instancePath: string, message?: string, params: Record<string, unknown>}} FastifyIssue */

// A schema can use this bound error marker to opt in to displaying paise as rupees.
export const paiseBound = "rd:paise-bound";
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
});

/** @param {string | undefined} header @returns {Language} */
export function validationLanguage(header) {
  for (const entry of header?.split(",") ?? []) {
    const language = entry.trim().toLowerCase().split(/[-;]/, 1)[0]?.trim();
    if (language === "hi" || language === "en") return language;
  }
  return "en";
}

/** @param {string} path */
function splitPath(path) {
  return path.split("/").slice(1);
}

/**
 * Keep Fastify's original validation errors and note missing values before the input is lost.
 * @template T, Result
 * @param {(options: T) => (input: unknown) => Result} compiler
 */
export function withMissingFields(compiler) {
  return (/** @type {T} */ options) => {
    const validate = compiler(options);
    return (/** @type {unknown} */ input) => {
      const result = validate(input);
      if (
        result &&
        typeof result === "object" &&
        "error" in result &&
        Array.isArray(result.error)
      ) {
        for (const issue of /** @type {FastifyIssue[]} */ (result.error)) {
          if (
            issue.keyword !== "invalid_type" &&
            issue.keyword !== "invalid_value" &&
            !(issue.keyword === "invalid_union" && typeof issue.params.discriminator === "string")
          )
            continue;
          let value = input;
          for (const key of splitPath(issue.instancePath)) {
            value =
              value !== null && typeof value === "object" && Object.hasOwn(value, key)
                ? /** @type {Record<string, unknown>} */ (value)[key]
                : undefined;
          }
          issue.params.missing = value === undefined;
        }
      }
      return result;
    };
  };
}

/** @param {readonly FastifyIssue[]} issues */
export function fastifyIssues(issues) {
  return issues.map(({ keyword, instancePath, message, params }) => ({
    ...params,
    code: keyword,
    path: splitPath(instancePath),
    message,
  }));
}

/**
 * @param {Issue} issue
 * @param {Language} language
 * @param {typeof validationMessages} catalogue
 */
function issueMessage(issue, language, catalogue) {
  /** @param {MessageKey} key @param {Record<string, string | number>} [params] */
  const format = (key, params) =>
    catalogue[key][language].replace(/\{(\w+)\}/g, (_, name) => String(params?.[name] ?? ""));

  if (issue.code === "invalid_type" || issue.code === "invalid_value") {
    // Plain Zod errors omit input by default. Its default invalid_type message is used only
    // to identify undefined values when the validator did not supply structured metadata.
    const missing =
      issue.missing ??
      (Object.hasOwn(issue, "input")
        ? issue.input === undefined
        : issue.code === "invalid_type" &&
          /^Invalid input: expected \w+, received undefined$/.test(issue.message ?? ""));
    if (missing) return format("FIELD_REQUIRED");
    if (issue.code === "invalid_value") return format("FIELD_OPTION");
    if (issue.expected === "int") return format("FIELD_WHOLE_NUMBER");
    if (issue.expected === "number") return format("FIELD_NUMBER");
    if (issue.expected === "string") return format("FIELD_TEXT");
    return format("FIELD_WRONG_TYPE");
  }
  if (issue.code === "invalid_format") {
    if (issue.format === "email") return format("FIELD_EMAIL_FORMAT");
    if (issue.format === "date") return format("FIELD_DATE_FORMAT");
    return format("FIELD_FORMAT");
  }
  if (issue.code === "invalid_union" && typeof issue.discriminator === "string") {
    return format(issue.missing ? "FIELD_REQUIRED" : "FIELD_OPTION");
  }
  if (issue.code === "too_small" || issue.code === "too_big") {
    const isMin = issue.code === "too_small";
    const bound = isMin ? issue.minimum : issue.maximum;
    if (typeof bound === "number" && Number.isFinite(bound)) {
      if (issue.origin === "string") {
        if (issue.exact) return format("FIELD_EXACT_LENGTH", { limit: bound });
        return isMin
          ? format("FIELD_MIN_LENGTH", { min: bound })
          : format("FIELD_MAX_LENGTH", { max: bound });
      }
      if (issue.origin === "number") {
        const limit = issue.message === paiseBound ? rupees.format(bound / 100) : bound;
        if (isMin)
          return format(issue.inclusive ? "FIELD_NUMBER_MIN" : "FIELD_NUMBER_ABOVE", { limit });
        return format(issue.inclusive ? "FIELD_NUMBER_MAX" : "FIELD_NUMBER_BELOW", { limit });
      }
    }
  }
  return format("FIELD_INVALID");
}

/**
 * @param {readonly Issue[]} issues
 * @param {Language} language
 * @param {typeof validationMessages} [catalogue]
 */
export function validationFields(issues, language, catalogue = validationMessages) {
  const fields = new Map();
  for (const issue of issues) {
    const { path } = issue;
    const segments =
      path.length > 1 && (path[0] === "body" || path[0] === "querystring") ? path.slice(1) : path;
    if (
      !segments.length ||
      !segments.every(
        (segment) =>
          typeof segment === "number" || (typeof segment === "string" && /^[\w-]+$/.test(segment)),
      )
    )
      continue;
    if (issue.code === "unrecognized_keys" || issue.code === "invalid_key") continue;
    const key = segments.join(".");
    if (!fields.has(key)) fields.set(key, issueMessage(issue, language, catalogue));
  }
  return /** @type {Record<string, string>} */ (Object.fromEntries(fields));
}
