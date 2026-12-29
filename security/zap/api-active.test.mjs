import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const bffSpec = JSON.parse(readFileSync(resolve(root, "contracts/bff-api/openapi.json"), "utf8"));
const adminSpec = JSON.parse(
  readFileSync(resolve(root, "contracts/admin-api/openapi.json"), "utf8"),
);
const activeYaml = readFileSync(resolve(root, "security/zap/api-active.yaml"), "utf8");
const baselineYaml = readFileSync(resolve(root, "security/zap/baseline.yaml"), "utf8");

function extractExcludes(yaml, sectionName) {
  const re = new RegExp(
    `- name: ${sectionName}[\\s\\S]*?excludePaths:\\n([\\s\\S]*?)(?:\\n    - name:|\\n  parameters:)`,
  );
  const match = yaml.match(re);
  assert.ok(match, `Missing excludePaths section for ${sectionName}`);
  return [...match[1].matchAll(/- '([^']+)'/g)].map((m) => m[1]);
}

function toPathRegex(pattern, host) {
  const prefix = `https://${host}\\.v2\\.localhost:\${RUDRA_ZAP_PORT}`;
  assert.ok(pattern.startsWith(prefix), `Unexpected origin prefix in exclusion: ${pattern}`);
  return new RegExp("^" + pattern.slice(prefix.length));
}

function samplePath(path) {
  return path.replace(/\{[^}]+\}/g, "sample-id");
}

function isExcluded(path, regexes) {
  const sample = samplePath(path);
  return regexes.some((rx) => rx.test(sample));
}

test("every excludePaths entry in api-active.yaml matches at least one OpenAPI contract path", () => {
  for (const [section, host, spec] of [
    ["api", "api", bffSpec],
    ["admin-api", "admin-api", adminSpec],
  ]) {
    const paths = Object.keys(spec.paths);
    const excludes = extractExcludes(activeYaml, section);
    assert.ok(excludes.length > 0, `${section} should define exclusions`);
    for (const pattern of excludes) {
      const rx = toPathRegex(pattern, host);
      const matches = paths.filter((p) => rx.test(samplePath(p)) || rx.test(p));
      assert.ok(
        matches.length > 0,
        `Stale exclusion in ${section}: ${pattern} matches no path in contract`,
      );
    }
  }
});

// Writes the active scan may send: lookups, quotes and support tickets of the fixture agent.
const allowedWrites = new Set([
  "/portal/support/v1/tickets",
  "/portal/support/v1/tickets/{id}/remarks",
  "/portal/recharge/v1/lookup",
  "/portal/recharge/v1/dth/customer-info",
  "/portal/bbps/v1/payments/quote",
  "/portal/bbps/v1/bills/fetch",
  "/portal/bbps/v1/consent",
  "/portal/bbps/v1/complaints",
  "/portal/dmt/v1/senders/lookup",
  "/portal/registration/v1/{option}",
  "/portal/downloads/v1/{id}/file",
  "/admin/report-config/v1/preview/definition",
  "/admin/report-config/v1/preview/lookup",
  "/admin/report-config/v1/preview/run",
]);

test("every write route is excluded from active scanning or explicitly allowed", () => {
  const scanned = [
    ["api", bffSpec],
    ["admin-api", adminSpec],
  ].flatMap(([section, spec]) => {
    const excludes = extractExcludes(activeYaml, section).map((p) => toPathRegex(p, section));
    return Object.entries(spec.paths)
      .filter(([, methods]) => ["post", "put", "patch", "delete"].some((m) => m in methods))
      .map(([path]) => path)
      .filter((path) => !isExcluded(path, excludes));
  });
  assert.deepEqual(scanned.sort(), [...allowedWrites].sort());
});

test("documented read-only routes stay in scope for active scanning", () => {
  const bffExcludes = extractExcludes(activeYaml, "api").map((p) => toPathRegex(p, "api"));
  const adminExcludes = extractExcludes(activeYaml, "admin-api").map((p) =>
    toPathRegex(p, "admin-api"),
  );

  for (const path of [
    "/portal/transactions/v1/transactions/{id}",
    "/portal/wallet/v1/wallet",
    "/portal/reports/v1/reports",
    "/portal/dashboard/v1/home",
  ]) {
    assert.ok(!isExcluded(path, bffExcludes), `Expected BFF read route to stay in scope: ${path}`);
  }
  for (const path of ["/admin/agents/v1/{id}", "/admin/credit/v1/requests/{id}"]) {
    assert.ok(
      !isExcluded(path, adminExcludes),
      `Expected admin read route to stay in scope: ${path}`,
    );
  }
});

test("baseline.yaml API requestor paths exist in the OpenAPI contracts", () => {
  const bffMatches = [
    ...baselineYaml.matchAll(/url: https:\/\/api\.v2\.localhost:\$\{RUDRA_ZAP_PORT\}(\/[^\s]+)/g),
  ].map((m) => m[1]);
  const adminMatches = [
    ...baselineYaml.matchAll(
      /url: https:\/\/admin-api\.v2\.localhost:\$\{RUDRA_ZAP_PORT\}(\/[^\s]+)/g,
    ),
  ].map((m) => m[1]);
  assert.ok(bffMatches.length > 0);
  assert.ok(adminMatches.length > 0);
  for (const path of bffMatches) {
    assert.ok(path in bffSpec.paths, `Missing BFF baseline path in contract: ${path}`);
  }
  for (const path of adminMatches) {
    assert.ok(path in adminSpec.paths, `Missing admin baseline path in contract: ${path}`);
  }
});
