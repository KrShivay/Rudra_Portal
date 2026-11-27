import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const local = {
  LOAD_SEED_ALLOW: "local",
  DEPLOY_ENV: "test",
  DATABASE_URL: "postgres://127.0.0.1/bff",
  SIM_DATABASE_URL: "postgres://127.0.0.1/coresim",
  REDIS_URL: "redis://127.0.0.1",
};

for (const [name, overrides, expected, args] of [
  ["explicit local opt-in", { LOAD_SEED_ALLOW: "" }, /LOAD_SEED_ALLOW=local/, []],
  ["production cleanup", { DEPLOY_ENV: "production" }, /local deploy/, ["--cleanup"]],
  ["remote BFF", { DATABASE_URL: "postgres://example.invalid/bff" }, /DATABASE_URL/, []],
  [
    "remote simulator",
    { SIM_DATABASE_URL: "postgres://example.invalid/coresim" },
    /SIM_DATABASE_URL/,
    [],
  ],
  [
    "connection overrides",
    { DATABASE_URL: "postgres://127.0.0.1/bff?host=example.invalid" },
    /DATABASE_URL/,
    [],
  ],
]) {
  test("load seed rejects " + name + " before configuration or connections", () => {
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", "scripts/seed-load.ts", ...args],
      {
        cwd: new URL("../bff/", import.meta.url),
        env: { ...process.env, ...local, ...overrides },
        encoding: "utf8",
        timeout: 10000,
      },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
  });
}
