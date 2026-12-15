const VALID_PLURAL_SELECTORS = new Set(["zero", "one", "two", "few", "many", "other"]);
const EXACT_SELECTOR_RE = /^=\d+$/;
const ARG_NAME_RE = /^[a-zA-Z0-9_]+$/;
const OFFSET_RE = /^offset:(\d+)$/;

/**
 * @typedef {{ type: "text"; value: string }} TextNode
 * @typedef {{ type: "pound" }} PoundNode
 * @typedef {{ type: "arg"; name: string }} ArgNode
 * @typedef {{ type: "plural"; name: string; offset: number; branches: Record<string, AstNode[]> }} PluralNode
 * @typedef {{ type: "select"; name: string; branches: Record<string, AstNode[]> }} SelectNode
 * @typedef {TextNode | PoundNode | ArgNode | PluralNode | SelectNode} AstNode
 */

/**
 * Parses an ICU MessageFormat pattern into an AST and collects validation errors + placeholders.
 * @param {string} pattern
 * @returns {{ ast: AstNode[]; errors: string[]; placeholders: string[] }}
 */
function parseIcuPattern(pattern) {
  /** @type {string[]} */
  const errors = [];
  /** @type {Set<string>} */
  const placeholders = new Set();
  let pos = 0;

  /**
   * @param {boolean} inPlural
   * @param {boolean} stopAtBrace
   * @returns {AstNode[]}
   */
  function parseNodes(inPlural, stopAtBrace) {
    /** @type {AstNode[]} */
    const nodes = [];
    let textBuf = "";

    const flushText = () => {
      if (textBuf.length > 0) {
        nodes.push({ type: "text", value: textBuf });
        textBuf = "";
      }
    };

    while (pos < pattern.length) {
      const ch = pattern[pos];

      if (ch === "'") {
        const next = pattern[pos + 1];
        if (next === "'") {
          textBuf += "'";
          pos += 2;
          continue;
        }
        if (next === "{" || next === "}" || (inPlural && next === "#")) {
          pos += 1;
          while (pos < pattern.length) {
            if (pattern[pos] === "'") {
              if (pattern[pos + 1] === "'") {
                textBuf += "'";
                pos += 2;
              } else {
                pos += 1;
                break;
              }
            } else {
              textBuf += pattern[pos];
              pos += 1;
            }
          }
          continue;
        }
        textBuf += "'";
        pos += 1;
        continue;
      }

      if (stopAtBrace && ch === "}") {
        flushText();
        return nodes;
      }

      if (!stopAtBrace && ch === "}") {
        errors.push(`Unmatched closing '}' at position ${pos}`);
        textBuf += ch;
        pos += 1;
        continue;
      }

      if (inPlural && ch === "#") {
        flushText();
        nodes.push({ type: "pound" });
        pos += 1;
        continue;
      }

      if (ch === "{") {
        flushText();
        nodes.push(parseArgument());
        continue;
      }

      textBuf += ch;
      pos += 1;
    }

    if (stopAtBrace) {
      errors.push("Unclosed '{' in message");
    }
    flushText();
    return nodes;
  }

  function skipWs() {
    while (pos < pattern.length && /\s/.test(/** @type {string} */ (pattern[pos]))) {
      pos += 1;
    }
  }

  /**
   * @returns {AstNode}
   */
  function parseArgument() {
    const startPos = pos;
    pos += 1; // skip '{'
    skipWs();

    const nameStart = pos;
    while (pos < pattern.length && /[^,}\s]/.test(/** @type {string} */ (pattern[pos]))) {
      pos += 1;
    }
    const name = pattern.slice(nameStart, pos);
    if (!name || !ARG_NAME_RE.test(name)) {
      errors.push(`Invalid placeholder name "${name}" at position ${startPos}`);
    } else {
      placeholders.add(name);
    }

    skipWs();
    if (pos >= pattern.length) {
      errors.push(`Unclosed '{' at position ${startPos}`);
      return { type: "arg", name };
    }

    if (pattern[pos] === "}") {
      pos += 1;
      return { type: "arg", name };
    }

    if (pattern[pos] !== ",") {
      errors.push(`Expected ',' or '}' after "${name}" at position ${pos}`);
      while (pos < pattern.length && pattern[pos] !== "}") pos += 1;
      if (pattern[pos] === "}") pos += 1;
      return { type: "arg", name };
    }

    pos += 1; // skip ','
    skipWs();

    const typeStart = pos;
    while (pos < pattern.length && /[^,}\s]/.test(/** @type {string} */ (pattern[pos]))) {
      pos += 1;
    }
    const argType = pattern.slice(typeStart, pos);
    skipWs();

    if (argType !== "plural" && argType !== "select") {
      errors.push(`Unsupported ICU argument type "${argType}" at position ${typeStart}`);
      while (pos < pattern.length && pattern[pos] !== "}") pos += 1;
      if (pattern[pos] === "}") pos += 1;
      return { type: "arg", name };
    }

    if (pattern[pos] !== ",") {
      errors.push(`Expected ',' after "${argType}" at position ${pos}`);
      while (pos < pattern.length && pattern[pos] !== "}") pos += 1;
      if (pattern[pos] === "}") pos += 1;
      return { type: "arg", name };
    }

    pos += 1; // skip ','
    skipWs();

    let offset = 0;
    if (argType === "plural") {
      const savePos = pos;
      const tokenStart = pos;
      while (pos < pattern.length && /[^\s{]/.test(/** @type {string} */ (pattern[pos]))) {
        pos += 1;
      }
      const token = pattern.slice(tokenStart, pos);
      const offsetMatch = OFFSET_RE.exec(token);
      if (offsetMatch) {
        offset = Number(offsetMatch[1]);
        skipWs();
      } else {
        pos = savePos;
      }
    }

    /** @type {Record<string, AstNode[]>} */
    const branches = {};
    while (pos < pattern.length && pattern[pos] !== "}") {
      skipWs();
      if (pattern[pos] === "}") break;

      const selStart = pos;
      while (pos < pattern.length && /[^\s{}]/.test(/** @type {string} */ (pattern[pos]))) {
        pos += 1;
      }
      const selector = pattern.slice(selStart, pos);
      if (!selector) {
        errors.push(`Expected selector in ${argType} at position ${pos}`);
        break;
      }
      if (
        argType === "plural" &&
        !VALID_PLURAL_SELECTORS.has(selector) &&
        !EXACT_SELECTOR_RE.test(selector)
      ) {
        errors.push(`Invalid plural selector "${selector}"`);
      }
      if (Object.hasOwn(branches, selector)) {
        errors.push(`Duplicate ${argType} selector "${selector}"`);
      }

      skipWs();
      if (pattern[pos] !== "{") {
        errors.push(`Expected '{' after selector "${selector}" at position ${pos}`);
        break;
      }
      pos += 1; // skip '{'
      const branchNodes = parseNodes(argType === "plural", true);
      if (pattern[pos] === "}") {
        pos += 1;
      }
      branches[selector] = branchNodes;
      skipWs();
    }

    if (pattern[pos] !== "}") {
      errors.push(`Unclosed ${argType} block for "${name}"`);
    } else {
      pos += 1;
    }

    if (Object.keys(branches).length === 0) {
      errors.push(`${argType} block for "${name}" must have at least one branch`);
    } else if (!Object.hasOwn(branches, "other")) {
      errors.push(`${argType} block for "${name}" must include an "other" branch`);
    }

    if (argType === "plural") {
      return { type: "plural", name, offset, branches };
    }
    return { type: "select", name, branches };
  }

  const ast = parseNodes(false, false);
  return {
    ast,
    errors,
    placeholders: [...placeholders].sort(),
  };
}

/**
 * Validates an ICU message string and returns any syntax errors and extracted placeholders.
 * @param {string} message
 * @returns {{ valid: boolean; errors: string[]; placeholders: string[] }}
 */
export function validateIcuMessage(message) {
  if (typeof message !== "string") {
    return { valid: false, errors: ["Message must be a string"], placeholders: [] };
  }
  const { errors, placeholders } = parseIcuPattern(message);
  return { valid: errors.length === 0, errors, placeholders };
}

/**
 * Resolves a message pattern from pack(s) using locale -> fallbackChain -> en -> englishDefault -> key.
 * @param {Record<string, Record<string, string>> | Record<string, string> | undefined} pack
 * @param {string} key
 * @param {string} locale
 * @param {readonly string[]} [fallbackChain]
 * @param {string} [englishDefault]
 * @returns {string}
 */
function resolvePattern(pack, key, locale, fallbackChain = [], englishDefault) {
  if (pack && typeof pack === "object") {
    const candidates = [];
    if (locale) candidates.push(locale);
    for (const fb of fallbackChain) {
      if (fb && !candidates.includes(fb)) candidates.push(fb);
    }
    if (!candidates.includes("en")) candidates.push("en");

    // Support both locale-keyed map ({ en: { k: v }, hi: { k: v } }) and flat map ({ k: v }).
    let isNested = false;
    for (const tag of candidates) {
      const entry = /** @type {Record<string, unknown>} */ (pack)[tag];
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        isNested = true;
        const val = /** @type {Record<string, unknown>} */ (entry)[key];
        if (typeof val === "string") return val;
      }
    }
    if (!isNested) {
      const direct = /** @type {Record<string, unknown>} */ (pack)[key];
      if (typeof direct === "string") return direct;
    }
  }
  return englishDefault !== undefined ? englishDefault : key;
}

/**
 * Evaluates a parsed ICU AST with values and locale.
 * @param {AstNode[]} nodes
 * @param {Record<string, unknown>} values
 * @param {string} locale
 * @param {number | null} [pluralNumber]
 * @returns {string}
 */
function evaluateNodes(nodes, values, locale, pluralNumber = null) {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") {
      out += node.value;
    } else if (node.type === "pound") {
      out += pluralNumber !== null ? new Intl.NumberFormat(locale).format(pluralNumber) : "#";
    } else if (node.type === "arg") {
      const val = Object.hasOwn(values, node.name) ? values[node.name] : undefined;
      if (val !== undefined && val !== null) {
        out += String(val);
      } else {
        out += `{${node.name}}`;
      }
    } else if (node.type === "plural") {
      const raw = Object.hasOwn(values, node.name) ? values[node.name] : undefined;
      const num = typeof raw === "number" ? raw : Number(raw);
      if (raw === undefined || raw === null || raw === "" || !Number.isFinite(num)) {
        out += `{${node.name}}`;
        continue;
      }
      const exactKey = `=${num}`;
      const adjusted = num - node.offset;
      let branch = Object.hasOwn(node.branches, exactKey) ? node.branches[exactKey] : undefined;
      if (!branch) {
        let category = "other";
        try {
          category = new Intl.PluralRules(locale).select(adjusted);
        } catch {
          category = new Intl.PluralRules("en").select(adjusted);
        }
        branch = node.branches[category] ?? node.branches.other;
      }
      if (branch) {
        out += evaluateNodes(branch, values, locale, adjusted);
      }
    } else if (node.type === "select") {
      const raw = Object.hasOwn(values, node.name) ? values[node.name] : undefined;
      const key = raw !== undefined && raw !== null ? String(raw) : "other";
      const branch = node.branches[key] ?? node.branches.other;
      if (branch) {
        out += evaluateNodes(branch, values, locale, pluralNumber);
      }
    }
  }
  return out;
}

/**
 * Formats a localized message from language packs using fallback chain and ICU formatting.
 * @param {Record<string, Record<string, string>> | Record<string, string> | undefined} pack
 * @param {string} key
 * @param {Record<string, unknown> | undefined} values
 * @param {string} [locale]
 * @param {readonly string[]} [fallbackChain]
 * @param {string} [englishDefault]
 * @returns {string}
 */
export function formatMessage(
  pack,
  key,
  values = {},
  locale = "en",
  fallbackChain = [],
  englishDefault,
) {
  const pattern = resolvePattern(pack, key, locale, fallbackChain, englishDefault);
  const safeValues = values ?? {};
  const { ast, errors } = parseIcuPattern(pattern);
  if (errors.length > 0) {
    return pattern;
  }
  const safeLocale = locale || "en";
  return evaluateNodes(ast, safeValues, safeLocale);
}
