import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { deployablePaths } from "./lib/audit-gate.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "release/sbom");
const paths = deployablePaths(root);
const packages = paths.map(
  (path) => JSON.parse(readFileSync(resolve(root, path, "package.json"), "utf8")).name,
);
if (
  packages.some((name) => !/^@rd\/[a-z0-9-]+$/.test(name)) ||
  new Set(packages).size !== packages.length
) {
  throw new Error("Invalid or duplicate deployable package name");
}
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const name of packages) {
  const file = resolve(output, `${name.slice(4)}.cdx.json`);
  const result = spawnSync(
    "pnpm",
    [
      "sbom",
      "--sbom-format",
      "cyclonedx",
      "--prod",
      "--lockfile-only",
      "--filter",
      name,
      "--out",
      file,
    ],
    { cwd: root, encoding: "utf8" },
  );
  if (result.status !== 0)
    throw new Error(
      `SBOM generation failed for ${name}: ${result.stderr || result.stdout || result.error}`,
    );
  const bom = JSON.parse(readFileSync(file, "utf8"));
  if (
    bom.bomFormat !== "CycloneDX" ||
    !Array.isArray(bom.components) ||
    !bom.components.length ||
    bom.metadata?.component?.group !== "@rd" ||
    bom.metadata.component.name !== name.slice(4)
  ) {
    throw new Error(`Invalid or empty SBOM for ${name}`);
  }
  console.log(`${name}: ${bom.components.length} components`);
}
console.log(`Generated ${packages.length} SBOMs in release/sbom/`);
