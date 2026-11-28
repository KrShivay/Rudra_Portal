import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findUnusedAssets, formatUnusedAssetsReport } from "../lib/find-unused-assets.mjs";

function write(root, rel, content) {
  const full = join(root, rel);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, content);
}

test("detects unused image, pdf, font assets and ignores referenced or excluded ones", () => {
  const temp = mkdtempSync(join(tmpdir(), "rd-assets-"));
  try {
    write(temp, "assets/used-by-ext.png", "png");
    write(temp, "apps/shell/public/used-no-ext.svg", "<svg id='used-no-ext'/>");
    write(temp, "packages/ui/src/orphan.woff2", "woff2");
    write(temp, "admin/web/public/manual.pdf", "pdf");
    write(temp, "apps/shell/dist/ignored.png", "png");
    write(
      temp,
      "apps/shell/src/App.tsx",
      'import "./used-by-ext.png"; const icon = "used-no-ext";',
    );

    const result = findUnusedAssets(temp);
    assert.deepEqual(result.images, []);
    assert.deepEqual(result.pdfs, ["admin/web/public/manual.pdf"]);
    assert.deepEqual(result.fonts, ["packages/ui/src/orphan.woff2"]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("detects unused --rd-* CSS tokens across var() and cssVar() calls", () => {
  const temp = mkdtempSync(join(tmpdir(), "rd-tokens-unused-"));
  try {
    write(
      temp,
      "packages/tokens/fintech.css",
      ":root {\n  --rd-fx-used: #fff;\n  --rd-fx-used-fn: #000;\n  --rd-primary-tint: #eef;\n  --rd-fx-unused: #123;\n}\n",
    );
    write(
      temp,
      "apps/shell/src/Box.tsx",
      'const s = { color: "var(--rd-fx-used)", bg: cssVar(ok ? "fx-used-fn" : "primaryTint") };',
    );

    const result = findUnusedAssets(temp);
    assert.deepEqual(result.cssTokens, ["--rd-fx-unused"]);
    assert.match(
      formatUnusedAssetsReport(result),
      /CSS tokens \(--rd-\*\) \(1\):\n  --rd-fx-unused/,
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
