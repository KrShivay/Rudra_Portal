import { describe, expect, it } from "vitest";
import palettesJson from "../palettes.json";
// @ts-expect-error untyped ESM script
import { checkPalettesContrast } from "../../../scripts/check-palette-contrast.mjs";

describe("palettes contrast gate", () => {
  it("passes WCAG AA contrast for all preset and neutral pairs", () => {
    const { checked, failures } = checkPalettesContrast(palettesJson);
    expect(checked).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });
});
