#!/usr/bin/env node
/**
 * CI check for SDK i18n keys:
 * 1. Extracts every TextRef `{ key, en }` from `contracts/sdk-config/samples/*.json`
 *    and verifies that each key has a non-empty `en` default.
 * 2. Extracts every `sdk.chrome.*` string literal matching
 *    /"(sdk\.chrome\.[a-zA-Z0-9_.-]+)"/ from `mobile/android/<module>/src/main`
 *    and verifies that each key is defined in `SEED_CHROME_EN` (`bff/src/modules/sdk/i18n/seed.ts`)
 *    and `BundledChromeStrings.en` (`mobile/android/core/src/main/kotlin/dev/rd/kit/core/i18n/KitStrings.kt`).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const samplesDir = join(root, "contracts", "sdk-config", "samples");
const androidDir = join(root, "mobile", "android");
const seedPath = join(root, "bff", "src", "modules", "sdk", "i18n", "seed.ts");
const kitStringsPath = join(
  androidDir,
  "core",
  "src",
  "main",
  "kotlin",
  "dev",
  "rd",
  "kit",
  "core",
  "i18n",
  "KitStrings.kt",
);

const CHROME_KEY_RE = /"(sdk\.chrome\.[a-zA-Z0-9_.-]+)"/g;

function extractKeysFromBlock(source, marker) {
  const start = source.indexOf(marker);
  if (start === -1) {
    throw new Error(`Could not find marker "${marker}"`);
  }
  const slice = source.slice(start, start + 4000);
  const keys = new Set();
  for (const match of slice.matchAll(CHROME_KEY_RE)) {
    keys.add(match[1]);
  }
  return keys;
}

function collectSampleTextRefs(node, sourceFile, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectSampleTextRefs(item, sourceFile, out);
    return;
  }
  if (
    typeof node.key === "string" &&
    typeof node.en === "string" &&
    Object.keys(node).length === 2
  ) {
    out.push({ key: node.key, en: node.en, file: sourceFile });
    return;
  }
  for (const val of Object.values(node)) {
    collectSampleTextRefs(val, sourceFile, out);
  }
}

function walkMainSources(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walkMainSources(full, out);
    } else if (full.endsWith(".kt") || full.endsWith(".java")) {
      out.push(full);
    }
  }
  return out;
}

const seedSource = readFileSync(seedPath, "utf8");
const seedChromeEn = extractKeysFromBlock(seedSource, "export const SEED_CHROME_EN");

const kitStringsSource = readFileSync(kitStringsPath, "utf8");
const bundledChromeEn = extractKeysFromBlock(kitStringsSource, "object BundledChromeStrings");

const missing = [];

// 1. Check TextRef keys from contracts/sdk-config/samples/*.json
const sampleFiles = readdirSync(samplesDir)
  .filter((f) => f.endsWith(".json"))
  .sort();
let sampleKeyCount = 0;
for (const file of sampleFiles) {
  const parsed = JSON.parse(readFileSync(join(samplesDir, file), "utf8"));
  const refs = [];
  collectSampleTextRefs(parsed, file, refs);
  for (const ref of refs) {
    sampleKeyCount += 1;
    if (!ref.en.trim()) {
      missing.push(`Sample ${ref.file}: TextRef "${ref.key}" has empty English default`);
    }
  }
}

// 2. Check sdk.chrome.* keys used in mobile/android/**/src/main
const androidModules = existsSync(androidDir)
  ? readdirSync(androidDir).filter((entry) => statSync(join(androidDir, entry)).isDirectory())
  : [];

const usedChromeKeys = new Map();
for (const mod of androidModules) {
  const mainDir = join(androidDir, mod, "src", "main");
  for (const file of walkMainSources(mainDir)) {
    const content = readFileSync(file, "utf8");
    for (const match of content.matchAll(CHROME_KEY_RE)) {
      const key = match[1];
      if (!usedChromeKeys.has(key)) usedChromeKeys.set(key, []);
      usedChromeKeys.get(key).push(relative(root, file));
    }
  }
}

for (const [key, files] of [...usedChromeKeys.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (!seedChromeEn.has(key)) {
    missing.push(`Missing from SEED_CHROME_EN (${seedPath}): ${key} (used in ${files[0]})`);
  }
  if (!bundledChromeEn.has(key)) {
    missing.push(
      `Missing from BundledChromeStrings.en (${kitStringsPath}): ${key} (used in ${files[0]})`,
    );
  }
}

if (missing.length > 0) {
  console.error("i18n key check failed:");
  for (const line of missing) console.error(`  - ${line}`);
  process.exit(1);
}

console.log(
  `i18n key check passed: ${sampleKeyCount} sample TextRef keys, ${usedChromeKeys.size} Android sdk.chrome keys verified.`,
);
