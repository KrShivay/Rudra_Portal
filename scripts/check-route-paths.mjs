#!/usr/bin/env node
/**
 * Fails when any tracked source file outside the explicit allowlist references
 * a BFF or admin-api route path that no longer exists in the committed
 * OpenAPI contracts (`contracts/bff-api/openapi.json`, `contracts/admin-api/openapi.json`).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkFileContent, loadContractMatchers } from "./lib/check-route-paths.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const matchers = loadContractMatchers(root);

const trackedFiles = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
  cwd: root,
  encoding: "utf8",
})
  .split(/\r?\n/)
  .filter(Boolean);

const findings = [];
for (const relPath of trackedFiles) {
  const absPath = resolve(root, relPath);
  if (!existsSync(absPath)) continue;
  const content = readFileSync(absPath, "utf8");
  findings.push(...checkFileContent(relPath, content, matchers));
}

if (findings.length > 0) {
  console.error(
    `Found ${findings.length} route path reference(s) missing from committed BFF/admin-api contracts:`,
  );
  for (const finding of findings) {
    console.error(`  ${finding.file}:${finding.line} -> ${finding.path}`);
  }
  process.exit(1);
}

console.log(`routes:check passed (${trackedFiles.length} files checked)`);
