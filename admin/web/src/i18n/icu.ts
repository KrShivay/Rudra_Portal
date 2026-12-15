export const PLURAL_CATEGORIES = ["zero", "one", "two", "few", "many", "other"] as const;

type ParsedArg = {
  name: string;
  type?: string;
  body?: string;
};

function scanIcu(text: string): { valid: boolean; error?: string; args: ParsedArg[] } {
  const args: ParsedArg[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "}") {
      return { valid: false, error: "Unmatched closing brace '}'.", args };
    }
    if (ch !== "{") {
      i += 1;
      continue;
    }
    let depth = 1;
    let j = i + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === "{") depth += 1;
      else if (text[j] === "}") depth -= 1;
      j += 1;
    }
    if (depth !== 0) {
      return { valid: false, error: "Unclosed ICU placeholder '{'.", args };
    }
    const inner = text.slice(i + 1, j - 1).trim();
    if (!inner) {
      return { valid: false, error: "Empty ICU placeholder '{}'.", args };
    }
    const comma = inner.indexOf(",");
    if (comma === -1) {
      if (!/^[A-Za-z0-9_]+$/.test(inner)) {
        return { valid: false, error: `Invalid placeholder name "${inner}".`, args };
      }
      args.push({ name: inner });
    } else {
      const name = inner.slice(0, comma).trim();
      const rest = inner.slice(comma + 1).trim();
      if (!/^[A-Za-z0-9_]+$/.test(name)) {
        return { valid: false, error: `Invalid placeholder name "${name}".`, args };
      }
      const secondComma = rest.indexOf(",");
      const type = (secondComma === -1 ? rest : rest.slice(0, secondComma)).trim();
      const body = secondComma === -1 ? "" : rest.slice(secondComma + 1).trim();
      if (type === "plural" || type === "select") {
        if (!/\bother\s*\{/.test(body)) {
          return {
            valid: false,
            error: `ICU ${type} "${name}" must include an "other" branch.`,
            args,
          };
        }
      }
      args.push({ name, type, body });
    }
    i = j;
  }
  return { valid: true, args };
}

export function extractPlaceholders(text: string): string[] {
  const { args } = scanIcu(text);
  return [...new Set(args.map((a) => a.name))];
}

export function validateIcu(value: string, englishValue?: string): string | null {
  if (!value) return null;
  const parsed = scanIcu(value);
  if (!parsed.valid) return parsed.error ?? "Invalid ICU syntax.";
  if (englishValue !== undefined) {
    const expected = new Set(extractPlaceholders(englishValue));
    const actual = new Set(parsed.args.map((a) => a.name));
    const missing = [...expected].filter((name) => !actual.has(name));
    const extra = [...actual].filter((name) => !expected.has(name));
    if (missing.length > 0 || extra.length > 0) {
      const parts: string[] = [];
      if (missing.length > 0) parts.push(`missing {${missing.join("}, {")}}`);
      if (extra.length > 0) parts.push(`unexpected {${extra.join("}, {")}}`);
      return `Placeholder mismatch: ${parts.join("; ")}.`;
    }
  }
  return null;
}

export function parsePlural(
  text: string,
): { variable: string; forms: Record<string, string> } | null {
  const parsed = scanIcu(text);
  const pluralArg = parsed.args.find((a) => a.type === "plural" && a.body);
  if (!pluralArg?.body) return null;
  const forms: Record<string, string> = {};
  const body = pluralArg.body;
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (i >= body.length) break;
    const keyStart = i;
    while (i < body.length && !/[\s{]/.test(body[i])) i += 1;
    const key = body.slice(keyStart, i);
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (body[i] !== "{") break;
    let depth = 1;
    const valStart = i + 1;
    i += 1;
    while (i < body.length && depth > 0) {
      if (body[i] === "{") depth += 1;
      else if (body[i] === "}") depth -= 1;
      i += 1;
    }
    forms[key] = body.slice(valStart, i - 1);
  }
  return { variable: pluralArg.name, forms };
}

export function formatPlural(variable: string, forms: Record<string, string>): string {
  const ordered = PLURAL_CATEGORIES.filter((cat) => cat === "other" || Boolean(forms[cat]?.trim()))
    .map((cat) => `${cat} {${forms[cat] ?? ""}}`)
    .join(" ");
  return `{${variable}, plural, ${ordered}}`;
}
