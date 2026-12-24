#!/usr/bin/env node
/**
 * CI check for SDK i18n keys:
 * 1. Extracts every TextRef `{ key, en }` from `contracts/sdk-config/samples/*.json`
 *    and verifies that each key has a non-empty `en` default.
 * 2. Extracts every `sdk.chrome.*` string literal from `mobile/android/<module>/src/main`
 *    and verifies that each key is defined in `BundledChromeStrings.en`.
 * 3. Extracts every Android chrome key + English default from
 *    `mobile/android/{core,forms,ui,camera,location,biometric}/src/main/**`
 *    (`BundledChromeStrings.en`, `BiometricStrings.en`, `FormsStrings.chrome`,
 *    `CameraStrings.text`, `LocationStrings.text`, plus resolved dynamic keys)
 *    and verifies that:
 *      - Every key exists (non-empty) in both `SEED_CHROME_EN` and `SEED_CHROME_HI`
 *      - `SEED_CHROME_EN[key]` matches the canonical Kotlin English default
 *      - `{placeholder}` tokens in `SEED_CHROME_EN[key]` and `SEED_CHROME_HI[key]` match
 *      - `SEED_CHROME_EN` and `SEED_CHROME_HI` have identical key sets
 * 4. Fails when a `FormsStrings.chrome` / `CameraStrings.text` / `LocationStrings.text`
 *    literal default, or a `KitUiStringSet` default, differs from the canonical English.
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
const biometricStringsPath = join(
  androidDir,
  "biometric",
  "src",
  "main",
  "kotlin",
  "dev",
  "rd",
  "kit",
  "biometric",
  "BiometricStrings.kt",
);

const uiStringsPath = join(
  androidDir,
  "ui",
  "src",
  "main",
  "kotlin",
  "dev",
  "rd",
  "kit",
  "ui",
  "components",
  "KitUiStrings.kt",
);
const uiBridgePath = join(
  androidDir,
  "core",
  "src",
  "main",
  "kotlin",
  "dev",
  "rd",
  "kit",
  "core",
  "brand",
  "KitUiStringsBridge.kt",
);

const CHROME_KEY_RE = /"(sdk\.chrome\.[a-zA-Z0-9_.-]+)"/g;
const KIT_MODULES = ["core", "forms", "ui", "camera", "location", "biometric"];

// Dynamic chrome calls in Kotlin whose keys/defaults are resolved from known branches/tables.
const RESOLVED_DYNAMIC_CHROME_KEYS = new Map([
  [
    "sdk.forms.review.yes",
    {
      en: "Yes",
      source: "mobile/android/forms/src/main/kotlin/dev/rd/kit/forms/ui/ReviewRows.kt:78",
    },
  ],
  [
    "sdk.forms.review.no",
    {
      en: "No",
      source: "mobile/android/forms/src/main/kotlin/dev/rd/kit/forms/ui/ReviewRows.kt:78",
    },
  ],
  [
    "sdk.attendance.error.mocked",
    {
      en: "Mock location detected. Turn off any fake-GPS app and try again.",
      source: "mobile/android/forms/src/main/kotlin/dev/rd/kit/forms/attendance/Attendance.kt:146",
    },
  ],
  [
    "sdk.attendance.error.outsideGeofence",
    {
      en: "You are outside the allowed attendance area.",
      source: "mobile/android/forms/src/main/kotlin/dev/rd/kit/forms/attendance/Attendance.kt:148",
    },
  ],
  [
    "sdk.attendance.error.locationStale",
    {
      en: "Your location is missing or out of date. Get a fresh location and try again.",
      source: "mobile/android/forms/src/main/kotlin/dev/rd/kit/forms/attendance/Attendance.kt:150",
    },
  ],
  [
    "sdk.attendance.error.retakeSelfie",
    {
      en: "The selfie could not be verified. Please retake it.",
      source: "mobile/android/forms/src/main/kotlin/dev/rd/kit/forms/attendance/Attendance.kt:152",
    },
  ],
]);

function extractBalancedBlock(source, marker, openChar = "{", closeChar = "}") {
  const markerIdx = source.indexOf(marker);
  if (markerIdx === -1) {
    throw new Error(`Could not find marker "${marker}"`);
  }
  const start = source.indexOf(openChar, markerIdx);
  if (start === -1) {
    throw new Error(`Could not find "${openChar}" after marker "${marker}"`);
  }
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === openChar) depth++;
      else if (ch === closeChar) {
        depth--;
        if (depth === 0) {
          return source.slice(start + 1, i);
        }
      }
    }
  }
  throw new Error(`Unbalanced "${openChar}...${closeChar}" for marker "${marker}"`);
}

function unescapeStringLiteral(raw) {
  return raw.replace(/\\"/g, '"').replace(/\\n/g, "\n").replace(/\\\\/g, "\\");
}

function parseTsRecordBlock(source, marker) {
  const body = extractBalancedBlock(source, marker, "{", "}");
  const map = new Map();
  const entryRe = /"([^"]+)"\s*:\s*(?:\n\s*)?"((?:[^"\\]|\\.)*)"/g;
  for (const match of body.matchAll(entryRe)) {
    map.set(match[1], unescapeStringLiteral(match[2]));
  }
  return map;
}

function parseBundledChromeEn(source) {
  const body = extractBalancedBlock(source, "val en: Map<String, String> = mapOf(", "(", ")");
  const map = new Map();
  const entryRe = /"([^"]+)"\s+to\s+"((?:[^"\\]|\\.)*)"/g;
  for (const match of body.matchAll(entryRe)) {
    map.set(match[1], unescapeStringLiteral(match[2]));
  }
  return map;
}

function parseBiometricEn(source) {
  const consts = new Map();
  for (const m of source.matchAll(/const val (KEY_[A-Z0-9_]+)\s*=\s*"([^"]+)"/g)) {
    consts.set(m[1], m[2]);
  }
  const body = extractBalancedBlock(source, "val en: Map<String, String> = mapOf(", "(", ")");
  const map = new Map();
  for (const m of body.matchAll(/(KEY_[A-Z0-9_]+)\s+to\s+"((?:[^"\\]|\\.)*)"/g)) {
    const key = consts.get(m[1]);
    if (key) {
      map.set(key, unescapeStringLiteral(m[2]));
    }
  }
  return map;
}

function extractCallArgs(src, startIdx) {
  let depth = 1;
  let i = startIdx;
  let inStr = false;
  let esc = false;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === "(") depth++;
      else if (ch === ")") depth--;
    }
    i++;
  }
  return src.slice(startIdx, i - 1);
}

function splitArgs(argsStr) {
  const parts = [];
  let cur = "";
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < argsStr.length; i++) {
    const ch = argsStr[i];
    if (inStr) {
      cur += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') {
        inStr = true;
        cur += ch;
      } else if (ch === "(" || ch === "{" || ch === "[") {
        depth++;
        cur += ch;
      } else if (ch === ")" || ch === "}" || ch === "]") {
        depth--;
        cur += ch;
      } else if (ch === "," && depth === 0) {
        parts.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function unquoteArg(arg) {
  const m = arg.match(/^(?:[a-zA-Z0-9_]+\s*=\s*)?"((?:[^"\\]|\\.)*)"$/);
  return m ? unescapeStringLiteral(m[1]) : null;
}

function extractPlaceholders(str) {
  return [...str.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();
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
const seedChromeEn = parseTsRecordBlock(seedSource, "export const SEED_CHROME_EN");
const seedChromeHi = parseTsRecordBlock(seedSource, "export const SEED_CHROME_HI");

const kitStringsSource = readFileSync(kitStringsPath, "utf8");
const bundledChromeEn = parseBundledChromeEn(kitStringsSource);

const biometricStringsSource = readFileSync(biometricStringsPath, "utf8");
const biometricEn = parseBiometricEn(biometricStringsSource);

const errors = [];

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
      errors.push(`Sample ${ref.file}: TextRef "${ref.key}" has empty English default`);
    }
  }
}

// 2. Check sdk.chrome.* literals against BundledChromeStrings.en, and collect all Kotlin chrome keys
const androidModules = existsSync(androidDir)
  ? readdirSync(androidDir).filter((entry) => statSync(join(androidDir, entry)).isDirectory())
  : [];

const usedSdkChromeLiterals = new Map();
for (const mod of androidModules) {
  const mainDir = join(androidDir, mod, "src", "main");
  for (const file of walkMainSources(mainDir)) {
    const content = readFileSync(file, "utf8");
    for (const match of content.matchAll(CHROME_KEY_RE)) {
      const key = match[1];
      if (!usedSdkChromeLiterals.has(key)) usedSdkChromeLiterals.set(key, []);
      usedSdkChromeLiterals.get(key).push(relative(root, file));
    }
  }
}

for (const [key, files] of [...usedSdkChromeLiterals.entries()].sort((a, b) =>
  a[0].localeCompare(b[0]),
)) {
  if (!bundledChromeEn.has(key)) {
    errors.push(
      `Missing from BundledChromeStrings.en (${kitStringsPath}): ${key} (used in ${files[0]})`,
    );
  }
}

// 3. Collect all canonical Kotlin chrome keys + EN defaults across KIT_MODULES
const kotlinChromeKeys = new Map();
for (const [key, en] of bundledChromeEn.entries()) {
  kotlinChromeKeys.set(key, { en, source: relative(root, kitStringsPath) });
}
for (const [key, en] of biometricEn.entries()) {
  if (!kotlinChromeKeys.has(key)) {
    kotlinChromeKeys.set(key, { en, source: relative(root, biometricStringsPath) });
  }
}
for (const [key, info] of RESOLVED_DYNAMIC_CHROME_KEYS.entries()) {
  if (!kotlinChromeKeys.has(key)) {
    kotlinChromeKeys.set(key, info);
  }
}

const CHROME_CALL_RE = /\b(FormsStrings\.chrome|CameraStrings\.text|LocationStrings\.text)\s*\(/g;
for (const mod of KIT_MODULES) {
  const mainDir = join(androidDir, mod, "src", "main");
  for (const file of walkMainSources(mainDir)) {
    if (!file.endsWith(".kt")) continue;
    const content = readFileSync(file, "utf8");
    for (const match of content.matchAll(CHROME_CALL_RE)) {
      const argsStr = extractCallArgs(content, match.index + match[0].length);
      const args = splitArgs(argsStr);
      const key = unquoteArg(args[0] ?? "");
      const def = unquoteArg(args[1] ?? "");
      if (key === null || def === null) continue;
      const canonical = kotlinChromeKeys.get(key);
      if (canonical === undefined) {
        kotlinChromeKeys.set(key, { en: def, source: relative(root, file) });
      } else if (canonical.en !== def) {
        // The bundled/seeded value wins at runtime, so a different call-site default is never shown.
        const line = content.slice(0, match.index).split("\n").length;
        errors.push(
          `English default mismatch for "${key}" at ${relative(root, file)}:${line}: call=${JSON.stringify(def)} vs canonical=${JSON.stringify(canonical.en)} (${canonical.source}); use a separate key for a different meaning`,
        );
      }
    }
  }
}

// :ui cannot read the catalogue, so its KitUiStringSet defaults must match the keys :core maps them to.
const uiDefaults = new Map(
  [
    ...extractBalancedBlock(
      readFileSync(uiStringsPath, "utf8"),
      "data class KitUiStringSet",
      "(",
      ")",
    ).matchAll(/val (\w+): String = "((?:[^"\\]|\\.)*)"/g),
  ].map((m) => [m[1], unescapeStringLiteral(m[2])]),
);
const uiKeys = new Map(
  [...readFileSync(uiBridgePath, "utf8").matchAll(/(\w+) = strings\.resolve\("([^"]+)"/g)].map(
    (m) => [m[1], m[2]],
  ),
);
if (uiDefaults.size === 0)
  errors.push(`No KitUiStringSet defaults found in ${relative(root, uiStringsPath)}`);
for (const [field, en] of uiDefaults) {
  const key = uiKeys.get(field);
  const canonical = kotlinChromeKeys.get(key);
  if (key === undefined) {
    errors.push(`KitUiStringSet.${field} is not mapped in ${relative(root, uiBridgePath)}`);
  } else if (canonical === undefined) {
    errors.push(`KitUiStringSet.${field} maps to unknown key "${key}"`);
  } else if (canonical.en !== en) {
    errors.push(
      `KitUiStringSet.${field} default ${JSON.stringify(en)} differs from "${key}" = ${JSON.stringify(canonical.en)}`,
    );
  }
}

// Verify every Kotlin chrome key is in SEED_CHROME_EN and SEED_CHROME_HI with exact EN parity
for (const [key, { en, source }] of [...kotlinChromeKeys.entries()].sort((a, b) =>
  a[0].localeCompare(b[0]),
)) {
  const seedEnVal = seedChromeEn.get(key);
  const seedHiVal = seedChromeHi.get(key);
  if (seedEnVal === undefined || !seedEnVal.trim()) {
    errors.push(
      `Missing or empty in SEED_CHROME_EN (${relative(root, seedPath)}): ${key} (from ${source})`,
    );
  } else if (seedEnVal !== en) {
    errors.push(
      `SEED_CHROME_EN mismatch for "${key}": seed=${JSON.stringify(seedEnVal)} vs Kotlin=${JSON.stringify(en)} (${source})`,
    );
  }
  if (seedHiVal === undefined || !seedHiVal.trim()) {
    errors.push(
      `Missing or empty in SEED_CHROME_HI (${relative(root, seedPath)}): ${key} (from ${source})`,
    );
  }
}

// Verify SEED_CHROME_EN <-> SEED_CHROME_HI key parity and placeholder parity
for (const [key, enVal] of seedChromeEn.entries()) {
  if (!seedChromeHi.has(key)) {
    errors.push(`Key "${key}" present in SEED_CHROME_EN but missing from SEED_CHROME_HI`);
    continue;
  }
  const hiVal = seedChromeHi.get(key);
  const enPh = extractPlaceholders(enVal);
  const hiPh = extractPlaceholders(hiVal);
  if (JSON.stringify(enPh) !== JSON.stringify(hiPh)) {
    errors.push(
      `Placeholder mismatch for "${key}": EN={${enPh.join(",")}} vs HI={${hiPh.join(",")}}`,
    );
  }
}
for (const key of seedChromeHi.keys()) {
  if (!seedChromeEn.has(key)) {
    errors.push(`Key "${key}" present in SEED_CHROME_HI but missing from SEED_CHROME_EN`);
  }
}

if (errors.length > 0) {
  console.error("i18n key check failed:");
  for (const line of errors) console.error(`  - ${line}`);
  process.exit(1);
}

console.log(
  `i18n key check passed: ${sampleKeyCount} sample TextRef keys, ${kotlinChromeKeys.size} Android chrome keys (EN + HI parity) verified.`,
);
