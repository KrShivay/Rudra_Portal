import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const healthy = {
  target: 100,
  minConnectedAfterReady: 99,
  loginFailures: 0,
  responseFailures: {},
  readyAt: "2026-11-21T00:00:00Z",
};

function check(t, changes, tolerance) {
  const dir = mkdtempSync(join(tmpdir(), "rudra-sse-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "summary.json");
  writeFileSync(file, JSON.stringify({ ...healthy, ...changes }));
  const env = { ...process.env };
  delete env.SSE_DROP_TOLERANCE;
  if (tolerance !== undefined) env.SSE_DROP_TOLERANCE = tolerance;
  return spawnSync(process.execPath, [new URL("./sse-check.mjs", import.meta.url).pathname, file], {
    encoding: "utf8",
    env,
  });
}

test("passes at the allowed drop and respects an overridden tolerance", (t) => {
  assert.equal(check(t, {}).status, 0);
  assert.equal(check(t, { minConnectedAfterReady: 95 }, "0.05").status, 0);
});

test("fails when connections drop below the threshold", (t) => {
  const result = check(t, { minConnectedAfterReady: 98 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /minConnectedAfterReady/);
});

test("reports 5xx responses and login failures", (t) => {
  const result = check(t, { responseFailures: { "sse:500": 2, "/me:503": 1 }, loginFailures: 1 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /responseFailures\.sse:500: 2/);
  assert.match(result.stderr, /responseFailures\.\/me:503: 1/);
  assert.match(result.stderr, /loginFailures: 1/);
});

test("fails when holders never reached readiness", (t) => {
  const result = check(t, { readyAt: null, minConnectedAfterReady: null });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /readyAt: null/);
});
