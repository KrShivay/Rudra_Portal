import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * File-path allowlist: files that legitimately reference Core `/v1/...` paths,
 * historical archives, or test fixtures. Each entry carries its reason.
 */
const FILE_ALLOWLIST = [
  { pattern: /^bff\/src\/core\//, reason: "Core contract, Core HTTP client, and Core simulator" },
  { pattern: /^admin\/api\/src\/modules\/kyc\/core\.ts$/, reason: "Admin-API Core KYC client" },
  {
    pattern: /^bff\/spec\/(?:core-|simulator|conformance\/|compare-core-openapi\.spec\.ts$)/,
    reason: "Core contract, simulator, and conformance specs",
  },
  { pattern: /^contracts\/core-api\//, reason: "Committed Core OpenAPI contract" },
  {
    pattern: /^docs\/CORE_CONTRACT\.md$/,
    reason: "Core contract specification (paths stay /v1/...)",
  },
  { pattern: /^docs\/core-handover\//, reason: "Core handover documentation" },
  { pattern: /^docs\/archive\//, reason: "Archived historical documentation" },
  { pattern: /^docs\/items\//, reason: "Historical triage item cards (WP15, PI-1)" },
  { pattern: /^V2_PLAN\.md$/, reason: "Historical plan references" },
  {
    pattern: /^scripts\/tests\/(?:gen-app-client|check-route-paths)\.test\.mjs$/,
    reason: "Unit test fixtures with synthetic or planted /v1/ paths",
  },
];

/**
 * Places that are allowed to reference Core `/v1/...` contract paths.
 */
const CORE_ALLOWED_FILE_PATTERN = /^(?:bff|admin\/api|docs|contracts)\//;

/**
 * External (non-BFF, non-admin-api) `/v1/` URLs or paths that are not in the
 * BFF or admin-api OpenAPI contracts.
 */
const EXTERNAL_PATH_ALLOWLIST = [
  { pattern: /^\/v1\/traces$/, reason: "OTLP trace export endpoint" },
  { pattern: /^\/v1\/metrics$/, reason: "OTLP metrics export endpoint" },
  { pattern: /^\/v1\/logs$/, reason: "OTLP logs export endpoint" },
  { pattern: /^\/loki\/api\/v1\/push$/, reason: "Grafana Loki push endpoint" },
  { pattern: /^\/v1\/saveCallData$/, reason: "sfrta reference sample endpoint" },
  { pattern: /^\/v1\/projects\//, reason: "Firebase Cloud Messaging HTTP v1 API" },
  { pattern: /^\/v1\/applications\//, reason: "Google Play Integrity API" },
  {
    pattern: /this\.packageName|:decodeIntegrityToken$/,
    reason: "Google Play Integrity decodeIntegrityToken API",
  },
];

/**
 * Specific per-file allowlist entries for negative tests (deliberately calling
 * non-existent/old routes) or specific planned/hidden routes not yet in the
 * committed OpenAPI contracts. Never allowlist a whole surface.
 */
const PATH_ALLOWLIST = [
  {
    file: /^docs\/(?:PG_PARITY|WEB_PARITY_BILLS|WEB_PARITY_MONEY|ONBOARDING_DATA)\.md$/,
    path: /^\/v1\/(?:agents\/\{agentId\}\/pg\/(?:transfers|fund-transfers|ecollect)|bbps\/consent|insurance\/renewals\/:id\/redirect|dmt\/(?:aft\/(?:sender|validate)|bc-limits|bc1\/beneficiaries)|aeps\/otp|onboarding\/submit)$/,
    reason: "Parity notes name proposed or superseded Core endpoints that are not in the contract",
  },
  {
    file: /^docs\/P9_FIELD_SDKS\.md$/,
    path: /^\/(?:admin\/i18n\/v1\/public|kyc\/i18n\/v1)\/\{locales,/,
    reason: "Shell-style shorthand for two real routes",
  },
  {
    file: /^bff\/spec\/auth\.spec\.ts$/,
    path: /^\/v1\/(?:\/?login|logout)$/,
    reason: "Negative tests for CSRF on path variants and 404 on the old login path",
  },
  {
    file: /^bff\/spec\/app-factor-routes\.spec\.ts$/,
    path: /^\/app\/auth\/v1\/(?:2fa|pin\/change|recovery\/(?:password|pin))$/,
    reason: "Negative test asserting portal-only routes are not mounted on /app/auth/v1",
  },
  {
    file: /^admin\/api\/spec\/credit-slips\.spec\.ts$/,
    path: /^\/admin\/credit\/v1\/slips\//,
    reason: "Negative test asserting old/non-existent slip path returns 404",
  },
  {
    file: /^docs\/APP_PARITY_MONEY\.md$/,
    path: /^\/app\/dmt\/v1\/sender\/kyc\/biometric$/,
    reason: "Planned future endpoint in WP-AD1 parity spec",
  },
  {
    file: /^docs\/APP_PARITY_SERVICES\.md$/,
    path: /^\/app\/(?:settlement\/v1\/liens|credit\/v1\/whitelist-banks)$/,
    reason: "Planned future endpoints in Android parity spec",
  },
  {
    file: /^docs\/APP_PARITY_SHELL\.md$/,
    path: /^\/app\/(?:public\/v1\/banners|devices\/v1\/devices(?:\/:id\/revoke)?)$/,
    reason: "Planned future endpoints in WP-APP-A1 parity spec",
  },
  {
    file: /^docs\/P9_FIELD_SDKS\.md$/,
    path: /^\/(?:sdk\/forms\/v1\/journeys\/\{id\}|kyc\/cases\/v1\/\{id\}\/decision|admin\/sdk-config\/v1\/journeys)$/,
    reason: "Illustrative route convention examples in P9 design doc",
  },
  {
    file: /^mobile\/android\/agent\/common\/src\/test\/kotlin\/com\/application\/rdagent\/common\/money\/MoneySubmitterTest\.kt$/,
    path: /^\/app\/recharge\/v1\/submit$/,
    reason: "Synthetic AppRoute fixture in MoneySubmitterTest",
  },
];

const BINARY_EXT =
  /\.(?:png|jpe?g|gif|webp|ico|svg|woff2?|ttf|eot|pdf|zip|jar|keystore|apk|aab|lock)$/i;

/**
 * Convert an OpenAPI path template (e.g. `/portal/credit/v1/requests/{id}`)
 * into a RegExp that matches both concrete paths and parameterized paths
 * (`{param}`, `:param`, `${expr}`).
 */
function compileContractMatcher(template) {
  const escaped = template
    .split(/(\{[^}]+\})/)
    .map((part) => {
      if (part.startsWith("{") && part.endsWith("}")) {
        return "(?:[^/]+|\\$\\{[^}]+\\})";
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
  return new RegExp(`^${escaped}$`);
}

function isParamPlaceholder(seg) {
  return (
    (seg.startsWith("{") && seg.endsWith("}")) ||
    (seg.startsWith("${") && seg.endsWith("}")) ||
    seg.startsWith(":")
  );
}

function matchesTemplateOrPrefix(candidate, templateSegsList) {
  const clean = candidate.replace(/\/+$/, "");
  const cSegs = clean.split("/").filter(Boolean);
  if (cSegs.length === 0) return false;
  return templateSegsList.some((tSegs) => {
    if (cSegs.length > tSegs.length) return false;
    for (let i = 0; i < cSegs.length; i++) {
      if (isParamPlaceholder(tSegs[i]) || isParamPlaceholder(cSegs[i])) continue;
      if (tSegs[i] !== cSegs[i]) return false;
    }
    return true;
  });
}

export function loadContractMatchers(root) {
  const bff = JSON.parse(readFileSync(resolve(root, "contracts/bff-api/openapi.json"), "utf8"));
  const admin = JSON.parse(readFileSync(resolve(root, "contracts/admin-api/openapi.json"), "utf8"));
  const core = JSON.parse(readFileSync(resolve(root, "contracts/core-api/openapi.json"), "utf8"));

  const bffAdminPaths = [...Object.keys(bff.paths ?? {}), ...Object.keys(admin.paths ?? {})];
  const corePaths = Object.keys(core.paths ?? {});

  return {
    bffAdmin: bffAdminPaths.map((template) => ({
      template,
      regex: compileContractMatcher(template),
      segments: template.split("/").filter(Boolean),
    })),
    core: corePaths.map((template) => ({
      template,
      regex: compileContractMatcher(template),
      segments: template.split("/").filter(Boolean),
    })),
    coreSegments: corePaths.map((template) => template.split("/").filter(Boolean)),
    bffAdminSegments: bffAdminPaths.map((template) => template.split("/").filter(Boolean)),
  };
}

export function isAllowlistedFile(relPath) {
  for (const entry of FILE_ALLOWLIST) {
    if (entry.pattern.test(relPath)) return entry.reason;
  }
  return null;
}

function isAllowlistedExternalPath(path, line) {
  for (const entry of EXTERNAL_PATH_ALLOWLIST) {
    if (entry.pattern.test(path)) return entry.reason;
  }
  if (/googleapis\.com\/v1\//.test(line)) return "Google API v1 endpoint";
  return null;
}

function isAllowlistedPath(relPath, path) {
  for (const entry of PATH_ALLOWLIST) {
    if (entry.file.test(relPath) && entry.path.test(path)) return entry.reason;
  }
  return null;
}

/**
 * Extract legacy `/v1/...` route literals that are NOT preceded by a surface/domain
 * segment (e.g. `/portal/auth/v1/me` is skipped, unprefixed v1 paths are extracted).
 */
export function extractLegacyV1Paths(rawLine) {
  // The Android SDK writes paths without the leading slash ("v1/...").
  const line = rawLine.replace(/(["'`])v1\//g, "$1/v1/");
  const results = [];
  const regex =
    /(?:^|[^A-Za-z0-9_-])(\/v1\/(?:[A-Za-z0-9_.:-]+|\$\{[^}]+\}|\{[^}]+\})(?:\/(?:[A-Za-z0-9_.:-]+|\$\{[^}]+\}|\{[^}]+\}))*)/g;
  let match;
  while ((match = regex.exec(line)) !== null) {
    let path = match[1].replace(/[.,;:'")\]}>$]+$/, "");
    if (path.length > 4) results.push(path);
  }
  return results;
}

/**
 * Extract new-style `/{surface}/{domain}/v{n}...` route literals.
 */
function extractNewStylePaths(line) {
  const results = [];
  const regex =
    /(?:^|[^A-Za-z0-9_-])(\/(?:portal|app|sdk|admin|kyc|partner)\/[a-z0-9_-]+\/v\d+(?:\/(?:[A-Za-z0-9_.:-]+|\$\{[^}]+\}|\{[^}]+\}))*)/g;
  let match;
  while ((match = regex.exec(line)) !== null) {
    let path = match[1].replace(/[.,;:'")\]}>$]+$/, "");
    // Strip trailing `${...}` if attached mid-segment (e.g. `/consent${path}`)
    path = path.replace(/\$\{[^}]*$/, "");
    if (path) results.push(path);
  }
  return results;
}

export function checkFileContent(relPath, content, matchers) {
  if (BINARY_EXT.test(relPath) || isAllowlistedFile(relPath)) return [];
  const bffAdminList = Array.isArray(matchers) ? matchers : matchers.bffAdmin;
  const coreList = Array.isArray(matchers) ? [] : matchers.core;
  const coreSegments = Array.isArray(matchers) ? [] : matchers.coreSegments;
  const bffAdminSegments = Array.isArray(matchers)
    ? matchers.map((m) => m.template.split("/").filter(Boolean))
    : matchers.bffAdminSegments;

  const findings = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    for (const candidate of extractLegacyV1Paths(line)) {
      if (isAllowlistedExternalPath(candidate, line)) continue;
      if (isAllowlistedPath(relPath, candidate)) continue;
      const normalized = candidate.replace(/\/:([A-Za-z0-9_]+)/g, "/{$1}");
      const existsInBffAdmin = bffAdminList.some(
        ({ regex }) => regex.test(candidate) || regex.test(normalized),
      );
      if (existsInBffAdmin) continue;

      const existsInCore =
        coreList.some(({ regex }) => regex.test(candidate) || regex.test(normalized)) ||
        matchesTemplateOrPrefix(normalized, coreSegments);
      if (existsInCore && CORE_ALLOWED_FILE_PATTERN.test(relPath)) continue;

      findings.push({ file: relPath, line: i + 1, path: candidate });
    }

    for (const candidate of extractNewStylePaths(line)) {
      if (isAllowlistedPath(relPath, candidate)) continue;
      if (!matchesTemplateOrPrefix(candidate, bffAdminSegments)) {
        findings.push({ file: relPath, line: i + 1, path: candidate });
      }
    }
  }
  return findings;
}
