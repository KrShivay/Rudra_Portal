import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { evaluateAudit, workspaceImporters } from "../lib/audit-gate.mjs";

const advisory = {
  id: 123,
  github_advisory_id: "GHSA-test",
  module_name: "example",
  severity: "high",
  findings: [{ paths: ["bff>example"] }],
};
const entry = { ghsa: "GHSA-test", package: "example", reason: "tracked", expires: "2026-12-01" };
const importers = workspaceImporters(fileURLToPath(new URL("../..", import.meta.url)));
const evaluate = (items, entries = []) => evaluateAudit(items, entries, "2026-11-22", importers);
test("only high and critical advisories block", () => {
  const rows = evaluate({
    a: advisory,
    b: { ...advisory, severity: "critical" },
    c: { ...advisory, severity: "moderate" },
  });
  assert.deepEqual(
    rows.map((row) => row.status),
    ["FAIL", "FAIL"],
  );
});
test("exceptions require matching advisory and package", () => {
  assert.equal(evaluate({ a: advisory }, [entry])[0].status, "allowed");
  assert.equal(
    evaluate({ a: advisory }, [{ ...entry, ghsa: undefined, id: 123 }])[0].status,
    "allowed",
  );
  assert.equal(evaluate({ a: advisory }, [{ ...entry, package: "other" }])[0].status, "FAIL");
  assert.equal(evaluate({ a: advisory }, [{ ...entry, ghsa: "GHSA-other" }])[0].status, "FAIL");
});
test("invalid and expired exceptions fail even without advisories", () => {
  for (const change of [
    { expires: "2026-11-21" },
    { expires: "2026-02-30" },
    { reason: "" },
    { ghsa: undefined },
  ]) {
    assert.throws(() => evaluate({}, [{ ...entry, ...change }]));
  }
  assert.doesNotThrow(() => evaluate({}, [{ ...entry, expires: "2026-11-22" }]));
});

test("only known non-deployed advisories are informational", () => {
  const legacy = "legacy__modules__dashboard_module>axios>example";
  const v2 = "apps__aeps>example";
  const status = (paths) => evaluate({ a: { ...advisory, findings: [{ paths }] } })[0].status;
  assert.equal(status([legacy]), "INFO legacy (not deployed)");
  assert.equal(status([legacy, v2]), "FAIL");
  assert.equal(status([v2]), "FAIL");
  assert.equal(status([]), "FAIL");
  assert.equal(
    evaluate({ a: { ...advisory, findings: [{ paths: [legacy] }, {}] } })[0].status,
    "FAIL",
  );
  assert.equal(status(["unknown>example"]), "FAIL");
  assert.equal(status(["packages__config>example"]), "INFO tooling (not deployed)");
  assert.equal(status([legacy, "packages__config>example"]), "INFO tooling (not deployed)");
  assert.equal(status(["packages__config>example", "unknown>example"]), "FAIL");
});

test("workspace production dependencies are followed transitively, excluding dev dependencies", () => {
  // apps/aeps -> @rd/ui -> @rd/tokens; @rd/config is a dev dependency.
  assert.ok(importers.deployed.has("packages__tokens"));
  assert.ok(importers.tooling.has("packages__config"));
  const status = (path) =>
    evaluate({ a: { ...advisory, findings: [{ paths: [path] }] } })[0].status;
  assert.equal(status("packages__tokens>example"), "FAIL");
  assert.equal(status("packages__config>example"), "INFO tooling (not deployed)");
});
