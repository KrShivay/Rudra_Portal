import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  checkFileContent,
  extractLegacyV1Paths,
  isAllowlistedFile,
  loadContractMatchers,
} from "../lib/check-route-paths.mjs";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const matchers = loadContractMatchers(root);

test("fails when a non-allowlisted file names an old BFF or admin-api /v1/ path", () => {
  const findings = checkFileContent(
    "e2e/example.spec.ts",
    'await page.request.get("/v1/transactions");\nawait page.request.post("/v1/kyc/profile");',
    matchers,
  );
  assert.deepEqual(findings, [
    { file: "e2e/example.spec.ts", line: 1, path: "/v1/transactions" },
    { file: "e2e/example.spec.ts", line: 2, path: "/v1/kyc/profile" },
  ]);
});

test("allows service-named routes that exist in the committed contracts", () => {
  const findings = checkFileContent(
    "e2e/example.spec.ts",
    [
      'await page.request.get("/portal/transactions/v1/transactions");',
      'await page.request.patch("/kyc/cases/v1/profile");',
      'await page.request.post("/admin/auth/v1/login");',
      'await page.request.get("/sdk/onboarding/v1/application");',
    ].join("\n"),
    matchers,
  );
  assert.deepEqual(findings, []);
});

test("allows external OTLP, Loki, sfrta, and FCM v1 endpoints", () => {
  const findings = checkFileContent(
    "deploy/ops/alloy.alloy",
    [
      'url = "http://loki:3100/loki/api/v1/push"',
      'url = "http://collector:4318/v1/traces"',
      'url = "https://example.test/v1/saveCallData"',
      'url = "https://fcm.googleapis.com/v1/projects/demo/messages:send"',
    ].join("\n"),
    matchers,
  );
  assert.deepEqual(findings, []);
});

test("allowlists Core client, simulator, specs, archive, and core-handover", () => {
  assert.ok(isAllowlistedFile("bff/src/core/client/index.ts"));
  assert.ok(isAllowlistedFile("bff/src/core/simulator/routes.ts"));
  assert.ok(isAllowlistedFile("admin/api/src/modules/kyc/core.ts"));
  assert.ok(isAllowlistedFile("bff/spec/core-contract.spec.ts"));
  assert.ok(isAllowlistedFile("docs/archive/old.md"));
  assert.ok(isAllowlistedFile("docs/core-handover/README.md"));
  assert.equal(isAllowlistedFile("e2e/auth/flows.spec.ts"), null);
});

test("extractLegacyV1Paths ignores service-named /v1/ segments", () => {
  assert.deepEqual(extractLegacyV1Paths('fetch("/portal/auth/v1/me")'), []);
  assert.deepEqual(extractLegacyV1Paths('fetch("/v1/me")'), ["/v1/me"]);
  assert.deepEqual(extractLegacyV1Paths('http.get("v1/onboarding/config")'), [
    "/v1/onboarding/config",
  ]);
});

test("accepts Core contract path in bff/ and rejects it in apps/", () => {
  const coreCall = 'await fetch("/v1/dmt/banks");';
  assert.deepEqual(checkFileContent("bff/src/modules/dmt/routes.ts", coreCall, matchers), []);
  assert.deepEqual(checkFileContent("apps/dmt/src/api.ts", coreCall, matchers), [
    { file: "apps/dmt/src/api.ts", line: 1, path: "/v1/dmt/banks" },
  ]);
});

test("rejects mistyped new-style path and accepts valid contract prefix", () => {
  assert.deepEqual(
    checkFileContent("apps/dmt/src/api.ts", 'fetch("/portal/dmt/v1/benficiaries")', matchers),
    [{ file: "apps/dmt/src/api.ts", line: 1, path: "/portal/dmt/v1/benficiaries" }],
  );
  assert.deepEqual(
    checkFileContent(
      "bff/src/app.ts",
      'app.register(dmtRoutes, { prefix: "/portal/dmt/v1" });\nurl.startsWith("/portal/transactions/v1/transactions");',
      matchers,
    ),
    [],
  );
});
