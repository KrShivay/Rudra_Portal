import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatMessage, validateIcuMessage } from "../src/i18n-format.js";

interface VectorFile {
  version: number;
  locales: Array<{ tag: string; direction: "ltr" | "rtl"; fallbackChain: string[] }>;
  packs: Record<string, Record<string, string>>;
  cases: Array<{
    id: string;
    locale: string;
    fallbackChain: string[];
    key: string;
    englishDefault?: string;
    values: Record<string, unknown>;
    expected: string;
    expectedDirection: "ltr" | "rtl";
  }>;
}

const vectors = JSON.parse(
  readFileSync(new URL("../../../contracts/sdk-config/i18n-vectors.json", import.meta.url), "utf8"),
) as VectorFile;

describe("i18n-vectors.json contract", () => {
  it("contains at least 40 test cases", () => {
    expect(vectors.cases.length).toBeGreaterThanOrEqual(40);
  });

  const directionByLocale = new Map(vectors.locales.map((l) => [l.tag, l.direction]));

  for (const tc of vectors.cases) {
    it(tc.id, () => {
      const actual = formatMessage(
        vectors.packs,
        tc.key,
        tc.values,
        tc.locale,
        tc.fallbackChain,
        tc.englishDefault,
      );
      expect(actual).toBe(tc.expected);
      expect(directionByLocale.get(tc.locale) ?? "ltr").toBe(tc.expectedDirection);
    });
  }
});

describe("formatMessage edge cases", () => {
  it("supports flat pack map", () => {
    expect(formatMessage({ "a.b": "Hi {name}" }, "a.b", { name: "Sam" }, "en")).toBe("Hi Sam");
  });

  it("handles missing plural value gracefully", () => {
    const pack = { en: { k: "{count, plural, one {# item} other {# items}}" } };
    expect(formatMessage(pack, "k", {}, "en")).toBe("{count}");
  });
});

describe("validateIcuMessage", () => {
  it("accepts valid plain, placeholder, plural, and select messages", () => {
    expect(validateIcuMessage("Hello {name}")).toEqual({
      valid: true,
      errors: [],
      placeholders: ["name"],
    });
    expect(
      validateIcuMessage("{count, plural, =0 {None} one {# item for {user}} other {# items}}"),
    ).toEqual({
      valid: true,
      errors: [],
      placeholders: ["count", "user"],
    });
    expect(validateIcuMessage("{role, select, admin {Admin} other {User}}")).toEqual({
      valid: true,
      errors: [],
      placeholders: ["role"],
    });
  });

  it("rejects unbalanced braces, missing other branch, and invalid plural selectors", () => {
    expect(validateIcuMessage("Hello {name").valid).toBe(false);
    expect(validateIcuMessage("Hello name}").valid).toBe(false);
    expect(validateIcuMessage("{count, plural, one {# item}}").valid).toBe(false);
    expect(validateIcuMessage("{count, plural, bogus {# item} other {# items}}").valid).toBe(false);
    expect(validateIcuMessage("{count, date, short}").valid).toBe(false);
  });
});
