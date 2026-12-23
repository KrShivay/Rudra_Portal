import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  contrastIssues,
  entryGroups,
  parseSdkConfig,
  type BrandConfig,
  type JourneyConfig,
} from "@rd/server-kit/sdk-config";

const __dirname = dirname(fileURLToPath(import.meta.url));
const samplesDir = resolve(__dirname, "../../../contracts/sdk-config/samples");

function loadSample(name: string): unknown {
  return JSON.parse(readFileSync(resolve(samplesDir, name), "utf8"));
}

describe("sdk-config samples", () => {
  it.each(["brand-default.json", "brand-sample-2.json"])(
    "%s parses and passes WCAG AA contrast error checks",
    (file) => {
      const parsed = parseSdkConfig(loadSample(file)) as BrandConfig;
      expect(parsed.kind).toBe("brand");
      const errors = contrastIssues(parsed).filter((i) => i.severity === "error");
      expect(errors).toEqual([]);
    },
  );

  it("journey-shop-visit.json parses cleanly and computes entryGroups", () => {
    const parsed = parseSdkConfig(loadSample("journey-shop-visit.json")) as JourneyConfig;
    expect(parsed.kind).toBe("journey");
    expect(parsed.id).toBe("shop-visit");
    const groups = entryGroups(parsed);
    expect(groups.map((g) => g.en)).toEqual([
      "Shop photo",
      "Customer type",
      "Customer details",
      "Visit schedule",
    ]);
  });

  it("journey-attendance.json parses cleanly and computes entryGroups", () => {
    const parsed = parseSdkConfig(loadSample("journey-attendance.json")) as JourneyConfig;
    expect(parsed.kind).toBe("journey");
    expect(parsed.id).toBe("attendance");
    const groups = entryGroups(parsed);
    expect(groups.map((g) => g.en)).toEqual([
      "Location check",
      "Live selfie",
      "Confirm and submit",
    ]);
  });

  it.each(["journey-loan-visit.json", "journey-loan-call.json"])(
    "%s parses cleanly as a journey",
    (file) => {
      const parsed = parseSdkConfig(loadSample(file)) as JourneyConfig;
      expect(parsed.kind).toBe("journey");
      expect(entryGroups(parsed).length).toBeGreaterThan(0);
    },
  );
});
