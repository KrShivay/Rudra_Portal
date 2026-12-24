import { describe, expect, it } from "vitest";
import {
  buildAllSeedPacks,
  SEED_CHROME_EN,
  SEED_CHROME_HI,
} from "../src/modules/sdk/i18n/seed.js";

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]!).sort();
}

describe("SDK chrome i18n seed parity", () => {
  it("has identical keys, non-empty values, and matching placeholders in EN and HI", () => {
    const enKeys = Object.keys(SEED_CHROME_EN).sort();
    const hiKeys = Object.keys(SEED_CHROME_HI).sort();
    expect(hiKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThanOrEqual(160);

    for (const key of enKeys) {
      const enVal = SEED_CHROME_EN[key]!;
      const hiVal = SEED_CHROME_HI[key]!;
      expect(enVal.trim(), `empty EN value for ${key}`).not.toBe("");
      expect(hiVal.trim(), `empty HI value for ${key}`).not.toBe("");
      expect(placeholders(hiVal), `placeholder mismatch for ${key}`).toEqual(
        placeholders(enVal),
      );
    }
  });

  it("includes full sdk.chrome EN and HI packs in buildAllSeedPacks()", () => {
    const packs = buildAllSeedPacks();
    const chromeEn = packs.find((p) => p.namespace === "sdk.chrome" && p.locale === "en");
    const chromeHi = packs.find((p) => p.namespace === "sdk.chrome" && p.locale === "hi");
    expect(chromeEn?.body).toEqual(SEED_CHROME_EN);
    expect(chromeHi?.body).toEqual(SEED_CHROME_HI);
  });
});
