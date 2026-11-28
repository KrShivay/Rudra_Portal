import { spawnSync } from "node:child_process";
import console from "node:console";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

if (!process.env.CORE_CONTRACT_BASE_URL?.trim()) {
  console.error("Set CORE_CONTRACT_BASE_URL to your Core sandbox URL.");
  process.exit(1);
}

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const flagsWithValue = new Set([
  "-c",
  "--config",
  "-r",
  "--root",
  "-t",
  "--testNamePattern",
  "--dir",
  "--reporter",
  "--outputFile",
  "--mode",
]);
let hasFileFilter = false;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (!arg) continue;
  if (flagsWithValue.has(arg)) {
    index += 1;
    continue;
  }
  if (!arg.startsWith("-")) {
    hasFileFilter = true;
    break;
  }
}

const targets = hasFileFilter ? [] : ["spec/core-contract.spec.ts", "spec/conformance"];
const bffRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const result = spawnSync("vitest", ["run", ...targets, ...args, "--reporter=verbose"], {
  cwd: bffRoot,
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
