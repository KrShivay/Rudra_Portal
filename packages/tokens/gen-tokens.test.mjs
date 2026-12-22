import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));

test("token generator reproduces portal outputs", () => {
  const temp = mkdtempSync(join(tmpdir(), "rd-tokens-"));
  try {
    for (const dir of ["scripts", "packages/tokens"]) {
      mkdirSync(join(temp, dir), { recursive: true });
    }
    cpSync(join(root, "scripts/gen-tokens.mjs"), join(temp, "scripts/gen-tokens.mjs"));
    for (const name of ["tokens.json", "brand.json", "fintech.json", "palettes.json"]) {
      cpSync(join(root, "packages/tokens", name), join(temp, "packages/tokens", name));
    }
    execFileSync(process.execPath, [join(temp, "scripts/gen-tokens.mjs")]);
    for (const name of [
      "portal.css",
      "fintech.css",
      "palettes.css",
      "src/index.ts",
      "src/palettes.ts",
    ]) {
      assert.equal(
        readFileSync(join(temp, "packages/tokens", name), "utf8"),
        readFileSync(join(root, "packages/tokens", name), "utf8"),
        name,
      );
    }
    const palettesCss = readFileSync(join(root, "packages/tokens/palettes.css"), "utf8");
    assert.match(palettesCss, /--rd-p-primary:\s*#047857;/);
    assert.match(palettesCss, /:root\[data-rd-palette="emerald-green"\]/);
    assert.match(palettesCss, /:root\[data-rd-palette="petrol-teal"\]\[data-rd-theme="dark"\]/);
    const palettesTs = readFileSync(join(root, "packages/tokens/src/palettes.ts"), "utf8");
    assert.match(palettesTs, /export type PaletteId =/);
    assert.match(palettesTs, /export const palettes =/);
    const fintechCss = readFileSync(join(root, "packages/tokens/fintech.css"), "utf8");
    assert.match(fintechCss, /--rd-fx-type-page-title:\s*1\.5rem;/);
    assert.match(fintechCss, /--rd-fx-type-body:\s*0\.875rem;/);
    assert.match(fintechCss, /--rd-fx-type-small:\s*0\.8125rem;/);
    assert.match(fintechCss, /--rd-fx-primary:\s*var\(--rd-p-primary\);/);
    const indexTs = readFileSync(join(root, "packages/tokens/src/index.ts"), "utf8");
    assert.match(indexTs, /sm:\s*"0\.875rem"/);
    assert.match(indexTs, /"2xl":\s*"1\.5rem"/);

    const kotlinRel = "mobile/android/ui/src/main/kotlin/dev/rd/kit/ui/tokens/KitTokens.kt";
    const kitTokensKt = readFileSync(join(temp, kotlinRel), "utf8");
    assert.equal(kitTokensKt, readFileSync(join(root, kotlinRel), "utf8"), "KitTokens.kt");
    assert.match(kitTokensKt, /val primary = Color\(0xFF2742D6\)/);
    assert.match(kitTokensKt, /val band = Color\(0xFF0E1430\)/);
    assert.match(kitTokensKt, /val brandSoft = Color\(0x245C73F5\)/);
    assert.match(kitTokensKt, /val pageTitle = 24\.sp/);
    assert.match(kitTokensKt, /val card = 14\.dp/);
    assert.match(kitTokensKt, /object KitPalettes/);
    assert.match(kitTokensKt, /object GraphiteEmerald/);
    assert.match(kitTokensKt, /object Neutral/);
    assert.match(kitTokensKt, /val overlay = Color\(0x66000000\)/);

    execFileSync(process.execPath, [join(temp, "scripts/gen-tokens.mjs"), "--check"]);
    writeFileSync(join(temp, kotlinRel), "// stale\n");
    assert.throws(
      () =>
        execFileSync(process.execPath, [join(temp, "scripts/gen-tokens.mjs"), "--check"], {
          stdio: "pipe",
        }),
      (err) => err.status === 1,
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

function hasAlpha(value) {
  const rgba = /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/.exec(value.trim());
  if (rgba) return Number(rgba[1]) > 0 && Number(rgba[1]) < 1;
  const hex8 = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})$/.exec(value.trim());
  if (hex8) return parseInt(hex8[1], 16) > 0 && parseInt(hex8[1], 16) < 255;
  return false;
}

test("every scrim token value has alpha", () => {
  const fintechJson = JSON.parse(readFileSync(join(root, "packages/tokens/fintech.json"), "utf8"));
  const tokensJson = JSON.parse(readFileSync(join(root, "packages/tokens/tokens.json"), "utf8"));
  for (const mode of ["light", "dark"]) {
    assert.ok(
      hasAlpha(fintechJson[mode].scrim),
      `fintech.json ${mode}.scrim must have alpha, got ${fintechJson[mode].scrim}`,
    );
  }
  assert.ok(
    hasAlpha(tokensJson.color.scrim),
    `tokens.json color.scrim must have alpha, got ${tokensJson.color.scrim}`,
  );
});
