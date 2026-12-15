import { createHash } from "node:crypto";
import { validateIcuMessage } from "@rd/server-kit/i18n-format";

interface I18nValidationIssue {
  key: string;
  code: "INVALID_VALUE" | "INVALID_ICU" | "PLACEHOLDER_MISMATCH";
  message: string;
}

export interface I18nPackValidationResult {
  valid: boolean;
  issues: I18nValidationIssue[];
  completenessPercent: number;
  missingKeys: string[];
}

export interface I18nPackDiffEntry {
  key: string;
  before?: string;
  after?: string;
}

export function packChecksum(body: Record<string, string>): string {
  const canonical = Object.fromEntries(
    Object.keys(body)
      .sort()
      .map((k) => [k, body[k]]),
  );
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, idx) => item === b[idx]);
}

export function validatePackAgainstEnglish(
  body: Record<string, string>,
  englishBody: Record<string, string> | null,
  locale: string,
): I18nPackValidationResult {
  const issues: I18nValidationIssue[] = [];

  for (const key of Object.keys(body).sort()) {
    const value = body[key];
    if (typeof value !== "string" || value.trim().length === 0) {
      issues.push({
        key,
        code: "INVALID_VALUE",
        message: "Translation value must be a non-empty string.",
      });
      continue;
    }

    const icu = validateIcuMessage(value);
    if (!icu.valid) {
      issues.push({
        key,
        code: "INVALID_ICU",
        message: icu.errors.join("; "),
      });
      continue;
    }

    if (locale !== "en" && englishBody && Object.hasOwn(englishBody, key)) {
      const enVal = englishBody[key]!;
      const enIcu = validateIcuMessage(enVal);
      if (enIcu.valid && !sameStringSet(icu.placeholders, enIcu.placeholders)) {
        issues.push({
          key,
          code: "PLACEHOLDER_MISMATCH",
          message: `Placeholders [${icu.placeholders.join(", ")}] do not match English [${enIcu.placeholders.join(", ")}].`,
        });
      }
    }
  }

  let completenessPercent = 100;
  let missingKeys: string[] = [];

  if (englishBody) {
    const enKeys = Object.keys(englishBody).sort();
    missingKeys = enKeys.filter((k) => typeof body[k] !== "string" || body[k].trim().length === 0);
    if (enKeys.length > 0) {
      completenessPercent = Math.floor(
        ((enKeys.length - missingKeys.length) / enKeys.length) * 100,
      );
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    completenessPercent,
    missingKeys,
  };
}

export function diffPack(
  before: Record<string, string> | undefined,
  after: Record<string, string>,
): I18nPackDiffEntry[] {
  const allKeys = new Set([...(before ? Object.keys(before) : []), ...Object.keys(after)]);
  const changes: I18nPackDiffEntry[] = [];
  for (const key of [...allKeys].sort()) {
    const prev = before && Object.hasOwn(before, key) ? before[key] : undefined;
    const next = Object.hasOwn(after, key) ? after[key] : undefined;
    if (prev !== next) {
      changes.push({
        key,
        ...(prev !== undefined ? { before: prev } : {}),
        ...(next !== undefined ? { after: next } : {}),
      });
    }
  }
  return changes;
}
