import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const path = (name) => resolve("deploy/local", name);
const read = (name) => readFileSync(path(name), "utf8");

test("backup scripts parse and reject unsafe restore arguments before touching services", () => {
  for (const name of ["backup.sh", "restore.sh", "drill.sh"])
    execFileSync("bash", ["-n", path(name)]);
  for (const args of [[], ["/tmp", "--target", "live"], ["/tmp", "--target", "invalid"]]) {
    assert.notEqual(spawnSync("bash", [path("restore.sh"), ...args]).status, 0);
  }
});

test("backup uses exported snapshots, checksums and Redis persistence", () => {
  const source = read("backup.sh");
  for (const term of [
    "pg_export_snapshot()",
    "--snapshot=",
    "BGSAVE",
    "redis.rdb",
    "SHA256SUMS",
    "rd_backup_last_success_timestamp_seconds",
  ]) {
    assert.ok(source.includes(term), term);
  }
  const restore = read("restore.sh");
  assert.ok(restore.indexOf("shasum -a 256 -c") < restore.indexOf("dropdb"));
  assert.match(restore, /target=scratch/);
  assert.match(restore, /--yes-i-mean-it/);
});
