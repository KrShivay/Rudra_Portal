import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

test("VM configuration validates arguments and positive sizes without Colima", () => {
  const run = (args, env = {}) =>
    spawnSync("bash", [resolve("deploy/local/vm.sh"), ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        COLIMA_CPUS: "2",
        COLIMA_MEMORY_GIB: "8",
        COLIMA_DISK_GIB: "",
        COLIMA_RESIZE: "0",
        ...env,
      },
    });
  assert.match(run(["--check-config"]).stdout, /2 CPU, 8 GiB/);
  for (const env of [
    { COLIMA_CPUS: "0" },
    { COLIMA_MEMORY_GIB: "1.5" },
    { COLIMA_DISK_GIB: "-1" },
    { COLIMA_PROFILE: "../bad" },
    { COLIMA_RESIZE: "yes" },
  ]) {
    assert.notEqual(run(["--check-config"], env).status, 0);
  }
  assert.notEqual(run(["--unknown"]).status, 0);
});

test("VM starts, protects running profiles and refuses disk shrink", () => {
  const dir = mkdtempSync(join(tmpdir(), "local-vm-"));
  const log = join(dir, "calls");
  try {
    writeFileSync(
      join(dir, "colima"),
      '#!/bin/sh\nif [ "$1" = list ]; then printf "%s\\n" "$FAKE_LIST"; else printf "%s\\n" "$*" >> "$FAKE_LOG"; fi\n',
      { mode: 0o755 },
    );
    const run = (entry, args = [], env = {}) => {
      writeFileSync(log, "");
      const result = spawnSync("bash", [resolve("deploy/local/vm.sh"), ...args], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${dir}${delimiter}${process.env.PATH}`,
          FAKE_LIST: entry ? JSON.stringify(entry) : "",
          FAKE_LOG: log,
          COLIMA_PROFILE: "default",
          COLIMA_CPUS: "2",
          COLIMA_MEMORY_GIB: "8",
          COLIMA_DISK_GIB: "",
          COLIMA_RESIZE: "0",
          ...env,
        },
      });
      return { ...result, calls: readFileSync(log, "utf8") };
    };
    const entry = {
      name: "default",
      status: "Running",
      cpus: 2,
      memory: 2 * 1073741824,
      disk: 60 * 1073741824,
    };
    assert.match(run(null).calls, /start --profile default --cpu 2 --memory 8/);
    const pending = run(entry);
    assert.notEqual(pending.status, 0);
    assert.match(pending.stderr, /pnpm deploy:local:vm --yes/);
    assert.match(pending.stdout, /data volumes stay/);
    assert.equal(pending.calls, "");
    const resized = run(entry, ["--yes"]);
    assert.equal(resized.status, 0, resized.stderr);
    assert.match(
      resized.calls,
      /stop --profile default\nstart --profile default --cpu 2 --memory 8/,
    );
    assert.match(resized.stdout, /DOCKER_HOST=unix:/);
    assert.equal(run({ ...entry, memory: 8 * 1073741824 }).calls, "");
    assert.notEqual(run(entry, ["--yes"], { COLIMA_DISK_GIB: "59" }).status, 0);
    assert.notEqual(run({ ...entry, status: "Broken" }).status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
