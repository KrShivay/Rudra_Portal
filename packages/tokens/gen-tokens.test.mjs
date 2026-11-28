import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
    for (const name of ["tokens.json", "brand.json", "fintech.json"]) {
      cpSync(join(root, "packages/tokens", name), join(temp, "packages/tokens", name));
    }
    execFileSync(process.execPath, [join(temp, "scripts/gen-tokens.mjs")]);
    for (const name of ["portal.css", "fintech.css", "src/index.ts"]) {
      assert.equal(
        readFileSync(join(temp, "packages/tokens", name), "utf8"),
        readFileSync(join(root, "packages/tokens", name), "utf8"),
        name,
      );
    }
    const fintechCss = readFileSync(join(root, "packages/tokens/fintech.css"), "utf8");
    assert.match(fintechCss, /--rd-fx-type-page-title:\s*1\.5rem;/);
    assert.match(fintechCss, /--rd-fx-type-body:\s*0\.875rem;/);
    assert.match(fintechCss, /--rd-fx-type-small:\s*0\.8125rem;/);
    const indexTs = readFileSync(join(root, "packages/tokens/src/index.ts"), "utf8");
    assert.match(indexTs, /sm:\s*"0\.875rem"/);
    assert.match(indexTs, /"2xl":\s*"1\.5rem"/);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
