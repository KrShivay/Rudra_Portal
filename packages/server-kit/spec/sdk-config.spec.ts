import { describe, expect, it } from "vitest";
import {
  contrastIssues,
  entryGroups,
  parseSdkConfig,
  portableRegexProblem,
  resolveBrandColors,
  sdkConfigJsonSchema,
  type BrandConfig,
  type JourneyConfig,
} from "@rd/server-kit/sdk-config";

const msg = (key: string, en = "Label") => ({ key, en });

function minimalBrand(overrides: Partial<BrandConfig> = {}): BrandConfig {
  return {
    kind: "brand",
    schemaVersion: 1,
    key: "test-brand",
    palette: "graphite-emerald",
    appName: msg("brand.test.name", "Test App"),
    logoUrl: "https://example.test/logo.png",
    radii: { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, pill: 999 },
    typography: {
      font: { preset: "inter" },
      pageTitle: 24,
      sectionTitle: 16,
      body: 14,
      small: 13,
      caption: 12,
    },
    locales: { default: "en", enabled: ["en", "hi"] },
    ...overrides,
  };
}

function minimalJourney(overrides: Partial<JourneyConfig> = {}): JourneyConfig {
  return {
    kind: "journey",
    schemaVersion: 1,
    id: "test-journey",
    version: 1,
    minSdkVersion: "1.0.0",
    title: msg("j.test.title", "Test Journey"),
    entry: {
      title: msg("j.test.entry.title", "Start"),
      purpose: msg("j.test.entry.purpose", "Collect details"),
    },
    allowedOrigins: ["https://api.example.test"],
    offline: { drafts: true, queue: true, maxAgeHours: 24 },
    submitTargets: {
      main: {
        endpoint: "bff:/sdk/forms/v1/submissions/test",
        method: "POST",
        body: "json",
        success: { httpStatus: "2xx" },
      },
    },
    startStep: "f1",
    steps: [
      {
        id: "f1",
        kind: "form",
        title: msg("j.test.f1.title", "Form"),
        group: msg("j.test.g1", "Basic details"),
        pages: [
          {
            id: "p1",
            fields: [
              { key: "name", type: "text", label: msg("j.test.name", "Name"), required: true },
            ],
          },
        ],
        next: "sub1",
      },
      {
        id: "sub1",
        kind: "submit",
        title: msg("j.test.sub1.title", "Submit"),
        targetId: "main",
        next: "res1",
      },
      {
        id: "res1",
        kind: "result",
        title: msg("j.test.res1.title", "Done"),
        messageSource: "defaultOnly",
        defaultMessage: msg("j.test.res1.msg", "Saved"),
        actions: [{ label: msg("j.test.done", "Done"), kind: "done" }],
      },
    ],
    ...overrides,
  };
}

describe("sdk-config schema", () => {
  it("exports JSON Schema via zod", () => {
    const schema = sdkConfigJsonSchema();
    expect(schema.$schema).toContain("json-schema.org");
    expect(Array.isArray(schema.anyOf) || Array.isArray(schema.oneOf)).toBe(true);
  });

  it("rejects unknown keys on strict objects and embedded non-English text", () => {
    expect(() => parseSdkConfig({ ...minimalBrand(), extra: 1 })).toThrow();
    expect(() =>
      parseSdkConfig(
        minimalBrand({
          appName: { key: "brand.test.name", en: "नमस्ते" },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseSdkConfig(
        minimalBrand({
          appName: {
            key: "brand.test.name",
            en: "Test",
            hi: "टेस्ट",
          } as unknown as BrandConfig["appName"],
        }),
      ),
    ).toThrow();
  });

  it("enforces portable regex subset and ReDoS guard", () => {
    expect(portableRegexProblem("^(?![\\s.]+$)[a-zA-Z\\s.]*$")).toBeNull();
    expect(portableRegexProblem("(a+)+")).toContain("nested");
    expect(portableRegexProblem("\\p{L}+")).toContain("Unicode property");
    expect(portableRegexProblem("(?<=a)b")).toContain("Lookbehind");
    expect(portableRegexProblem("(?<name>a)")).toContain("Named capturing");
    expect(portableRegexProblem("(a)\\1")).toContain("Numeric backreferences");
    expect(portableRegexProblem("(?i:abc)")).toContain("Inline regex flags");
    expect(portableRegexProblem("a[b[c]")).toContain("Unescaped '['");
  });

  it("rejects condition nesting deeper than 3", () => {
    const d4 = {
      all: [{ any: [{ all: [{ any: [{ field: "name", op: "notEmpty" }] }] }] }],
    };
    const j = minimalJourney();
    j.steps[0] = {
      id: "f1",
      kind: "form",
      title: msg("j.test.f1.title", "Form"),
      pages: [
        {
          id: "p1",
          fields: [
            {
              key: "name",
              type: "text",
              label: msg("j.test.name", "Name"),
              visibleIf: d4 as never,
            },
          ],
        },
      ],
      next: "sub1",
    };
    expect(() => parseSdkConfig(j)).toThrow();
  });

  it("reports unreachable steps, unknown fields, and duplicate payloadKeys per submit", () => {
    const j = minimalJourney();
    j.steps.push({
      id: "orphan",
      kind: "result",
      title: msg("j.test.orphan", "Orphan"),
      messageSource: "defaultOnly",
      defaultMessage: msg("j.test.orphan.msg", "Orphan"),
      actions: [{ label: msg("j.test.done", "Done"), kind: "done" }],
    });
    expect(() => parseSdkConfig(j)).toThrow(/Unreachable step/);

    const j2 = minimalJourney();
    j2.steps[0] = {
      id: "f1",
      kind: "form",
      title: msg("j.test.f1.title", "Form"),
      pages: [
        {
          id: "p1",
          fields: [
            { key: "f1", payloadKey: "dup", type: "text", label: msg("j.test.f1", "F1") },
            { key: "f2", payloadKey: "dup", type: "text", label: msg("j.test.f2", "F2") },
          ],
        },
      ],
      next: "sub1",
    };
    expect(() => parseSdkConfig(j2)).toThrow(/Duplicate payloadKey/);

    const j3 = minimalJourney();
    j3.steps[0] = {
      id: "f1",
      kind: "form",
      title: msg("j.test.f1.title", "Form"),
      pages: [
        {
          id: "p1",
          fields: [
            { key: "shopAddress", type: "text", label: msg("j.test.sa", "SA") },
            {
              key: "addr",
              type: "addressBlock",
              label: msg("j.test.addr", "Addr"),
              addressConfig: {
                parts: {
                  line: {
                    payloadKey: "shopAddress",
                    label: msg("j.test.line", "Line"),
                    required: true,
                  },
                },
              },
            },
          ],
        },
      ],
      next: "sub1",
    };
    expect(() => parseSdkConfig(j3)).toThrow(/Duplicate payloadKey/);
  });

  it("rejects submit endpoints outside allowedOrigins", () => {
    const j = minimalJourney({
      submitTargets: {
        main: {
          endpoint: "https://evil.example.test/submit",
          method: "POST",
          body: "json",
          success: { httpStatus: "2xx" },
        },
      },
    });
    expect(() => parseSdkConfig(j)).toThrow(/allowedOrigins/);
  });

  it("computes entryGroups in reachable traversal order, resolveBrandColors, and contrastIssues", () => {
    const j = parseSdkConfig(minimalJourney()) as JourneyConfig;
    expect(entryGroups(j)).toEqual([{ key: "j.test.g1", en: "Basic details" }]);

    const b = parseSdkConfig(minimalBrand()) as BrandConfig;
    expect(resolveBrandColors(b, "light").primary).toBe("#047857");
    expect(resolveBrandColors(b, "dark").overlay).toBe("#00000099");
    expect(contrastIssues(b)).toEqual([]);

    const badBrand = minimalBrand({
      overrides: { light: { primary: "#CCCCCC", onPrimary: "#FFFFFF" } },
    });
    const badErrors = contrastIssues(badBrand);
    expect(badErrors.length).toBe(1);
    expect(badErrors[0]?.backgroundRole).toBe("primary");
    expect(badErrors[0]?.severity).toBe("error");
  });

  it("enforces custom palette, custom font, and locales rules on brand", () => {
    expect(() => parseSdkConfig(minimalBrand({ palette: "custom" }))).toThrow(/colors is required/);
    expect(() =>
      parseSdkConfig(
        minimalBrand({
          palette: "custom",
          overrides: { light: { primary: "#000000" } },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseSdkConfig(
        minimalBrand({
          typography: {
            ...minimalBrand().typography,
            font: {
              custom: {
                family: "CustomSans",
                files: [
                  {
                    weight: 400,
                    style: "normal",
                    url: "http://insecure.example/font.ttf",
                    sha256: "a".repeat(64),
                  },
                ],
              },
            },
          },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseSdkConfig(
        minimalBrand({
          typography: {
            ...minimalBrand().typography,
            font: {
              custom: {
                family: "CustomSans",
                files: [
                  {
                    weight: 400,
                    style: "normal",
                    url: "https://cdn.example/font.ttf",
                    sha256: "not-hex",
                  },
                ],
              },
            },
          },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseSdkConfig(minimalBrand({ locales: { default: "hi", enabled: ["hi"] } })),
    ).toThrow(/locales\.enabled must include/);
    expect(() =>
      parseSdkConfig(minimalBrand({ locales: { default: "mr", enabled: ["en", "hi"] } })),
    ).toThrow(/locales\.default/);
  });
});
