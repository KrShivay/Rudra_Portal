import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

function fixture(fn) {
  const root = mkdtempSync(join(tmpdir(), "local-release-"));
  try {
    fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("deploy and rollback dry runs stage in order without creating a release", () =>
  fixture((root) => {
    const env = { ...process.env, LOCAL_ROOT: join(root, "local"), RELEASE: "test-release" };
    const output = execFileSync("bash", ["deploy/local/deploy.sh", "--dry-run"], {
      env,
      encoding: "utf8",
    });
    assert.ok(output.indexOf("@rd/bff build") < output.indexOf("package-bff.mjs"));
    assert.ok(output.indexOf("package-bff.mjs") < output.indexOf("frontend:build"));
    assert.ok(output.indexOf("dashboard/test-release") < output.indexOf("credit/test-release"));
    assert.ok(output.indexOf("credit/test-release") < output.indexOf("recharge/test-release"));
    assert.ok(output.indexOf("recharge/test-release") < output.indexOf("bbps/test-release"));
    assert.ok(output.indexOf("bbps/test-release") < output.indexOf("dmt/test-release"));
    assert.ok(output.indexOf("dmt/test-release") < output.indexOf("aeps/test-release"));
    assert.ok(output.indexOf("aeps/test-release") < output.indexOf("settlement/test-release"));
    assert.ok(output.indexOf("settlement/test-release") < output.indexOf("upi/test-release"));
    assert.ok(output.indexOf("upi/test-release") < output.indexOf("pg/test-release"));
    assert.ok(output.indexOf("pg/test-release") < output.indexOf("insurance/test-release"));
    assert.ok(output.indexOf("insurance/test-release") < output.indexOf("cms/test-release"));
    assert.ok(output.indexOf("cms/test-release") < output.indexOf("network/test-release"));
    assert.ok(output.indexOf("network/test-release") < output.indexOf("devices/test-release"));
    assert.ok(output.indexOf("devices/test-release") < output.indexOf("registration/test-release"));
    assert.ok(output.indexOf("registration/test-release") < output.indexOf("shell/test-release"));
    assert.match(output, /restore previous state on failure/);
    assert.equal(existsSync(env.LOCAL_ROOT), false);
    const rollback = execFileSync("bash", ["deploy/local/rollback.sh", "--dry-run"], {
      env,
      encoding: "utf8",
    });
    assert.match(rollback, /--rollback/);
    assert.equal(existsSync(env.LOCAL_ROOT), false);
  }));

test("activation rejects unsafe domains, invalid ports and unsupported upstreams", () =>
  fixture((root) => {
    const env = { ...process.env, LOCAL_ROOT: join(root, "local"), RELEASE: "r1" };
    for (const override of [
      { PORTAL_DOMAIN: "bad;touch /tmp/unsafe" },
      { HTTP_PORT: "65536" },
      { BFF_PORTS: "3003 3004" },
    ]) {
      const result = spawnSync("bash", ["deploy/local/activate.sh", "--dry-run"], {
        env: { ...env, ...override },
        encoding: "utf8",
      });
      assert.notEqual(result.status, 0);
      assert.equal(existsSync(env.LOCAL_ROOT), false);
    }
  }));

test("agents invoke Node with the intended env file, port and marker", () =>
  fixture((root) => {
    const localRoot = join(root, "local");
    mkdirSync(join(localRoot, "srv/rudra/bff/current"), { recursive: true });
    const node = join(root, "fake-node");
    writeFileSync(node, '#!/bin/bash\nprintf "%s\\n" "$PORT" "$TEST_AUTH_HOST_MARKER" "$@"\n', {
      mode: 0o755,
    });
    const env = {
      ...process.env,
      LOCAL_ROOT: localRoot,
      NODE_BIN: node,
      PORT: "",
      TEST_AUTH_HOST_MARKER: "",
    };
    const api = execFileSync("bash", ["deploy/local/launchd/run.sh", "bff", "3002"], {
      env,
      encoding: "utf8",
    });
    assert.match(api, /^3002\n/);
    assert.ok(api.includes(join(localRoot, "etc/rudra-test-auth")));
    assert.ok(api.includes(`--env-file=${localRoot}/etc/rudra-bff/bff.env`));
    assert.ok(api.includes(`--env-file-if-exists=${localRoot}/runtime/local/otel.env`));
    assert.match(api, /dist\/server\.js/);
    const audit = execFileSync("bash", ["deploy/local/launchd/run.sh", "audit"], {
      env,
      encoding: "utf8",
    });
    assert.ok(audit.includes(`--env-file=${localRoot}/etc/rudra-bff/migrator.env`));
    assert.match(audit, /--audit-partitions-only/);
  }));

for (const rollback of [false, true]) {
  test(
    rollback
      ? "explicit rollback swaps admin releases and environments"
      : "failed nginx validation restores the prior release and environments",
    () =>
      fixture((root) => {
        const local = join(root, "local");
        const bff = join(local, "srv/rudra/bff");
        const envdir = join(local, "etc/rudra-bff");
        const adminApi = join(local, "srv/rudra/admin-api");
        const adminWeb = join(local, "srv/rudra/admin/web");
        const adminEnv = join(local, "etc/rudra-admin");
        const opsDir = join(local, "runtime/local");
        const opsEnv = join(opsDir, "otel.env");
        const priorEndpoint = 'OTEL_EXPORTER_OTLP_ENDPOINT="http://127.0.0.1:4318"\n';
        mkdirSync(opsDir, { recursive: true });
        writeFileSync(opsEnv, priorEndpoint);
        const grants = join(root, "applied-grants.sql");
        const launchctlLog = join(root, "launchctl.log");
        const bin = join(root, "bin");
        mkdirSync(bin, { recursive: true });
        mkdirSync(envdir, { recursive: true });
        mkdirSync(adminEnv, { recursive: true });
        mkdirSync(join(root, "Library/LaunchAgents"), { recursive: true });
        for (const release of ["old", "new"]) {
          const dir = join(bff, release);
          mkdirSync(join(dir, "dist/platform"), { recursive: true });
          mkdirSync(join(dir, "dist/modules/test-auth"), { recursive: true });
          writeFileSync(join(dir, "package.json"), '{"type":"module"}');
          writeFileSync(
            join(dir, "dist/platform/config.js"),
            "export const loadConfig = () => ({ DEPLOY_ENV:'test', NODE_ENV:'production', HOST:'127.0.0.1', TRUST_PROXY:1, SHUTDOWN_TIMEOUT_MS:10000, PORTAL_ORIGIN:'https://example.test' });",
          );
          writeFileSync(
            join(dir, "dist/modules/test-auth/test-auth.js"),
            "export function assertTestAuthHost() {}",
          );
          writeFileSync(join(dir, "migrate.mjs"), "");
          writeFileSync(join(dir, "dist/simulator.js"), "");
          const apiDist = join(adminApi, release, "dist");
          const webDist = join(adminWeb, release);
          mkdirSync(join(apiDist, "platform"), { recursive: true });
          mkdirSync(webDist, { recursive: true });
          writeFileSync(join(adminApi, release, "package.json"), '{"type":"module"}');
          writeFileSync(join(apiDist, "server.js"), "");
          writeFileSync(
            join(apiDist, "platform/config.js"),
            "export const loadConfig = () => ({ NODE_ENV:'production', ADMIN_HOST:'127.0.0.1', ADMIN_WEB_ORIGIN:'https://admin.v2.localhost:8443', ADMIN_PORT:3301, DATABASE_URL:'postgres://admin_app@127.0.0.1/bff' });",
          );
          writeFileSync(join(webDist, "index.html"), "<html></html>");
          writeFileSync(
            join(webDist, "config.json"),
            '{"adminApiUrl":"https://admin-api.v2.localhost:8443"}',
          );
        }
        for (const app of [
          "dashboard",
          "credit",
          "recharge",
          "bbps",
          "dmt",
          "aeps",
          "settlement",
          "upi",
          "pg",
          "insurance",
          "cms",
          "network",
          "devices",
          "registration",
          "shell",
        ]) {
          for (const release of ["old", "new"])
            mkdirSync(join(local, "srv/rudra/portal", app, release), { recursive: true });
        }
        const releaseDirs = [
          bff,
          adminApi,
          adminWeb,
          ...[
            "dashboard",
            "credit",
            "recharge",
            "bbps",
            "dmt",
            "aeps",
            "settlement",
            "upi",
            "pg",
            "insurance",
            "cms",
            "network",
            "shell",
          ].map((app) => join(local, "srv/rudra/portal", app)),
        ];
        for (const dir of releaseDirs) {
          execFileSync("ln", ["-s", rollback ? "new" : "old", join(dir, "current")]);
          execFileSync("ln", ["-s", "old", join(dir, "previous")]);
        }
        writeFileSync(join(envdir, "bff.env"), "CURRENT_RUNTIME=1\n");
        writeFileSync(join(envdir, "migrator.env"), "CURRENT_MIGRATOR=1\n");
        writeFileSync(join(envdir, "previous.env"), "PREVIOUS_RUNTIME=1\n");
        writeFileSync(join(envdir, "previous-migrator.env"), "PREVIOUS_MIGRATOR=1\n");
        writeFileSync(join(envdir, "previous-core-sim.env"), "PREVIOUS_SIM=1\n");
        writeFileSync(join(adminEnv, "admin-api.env"), "DEPLOY_ENV=test\nCURRENT_ADMIN=1\n", {
          mode: 0o600,
        });
        writeFileSync(
          join(adminEnv, "previous-admin-api.env"),
          "DEPLOY_ENV=test\nPREVIOUS_ADMIN=1\n",
          { mode: 0o600 },
        );
        for (const [name, body] of Object.entries({
          sops: "printf 'DEPLOY_ENV=test\\nNEW_ENV=1\\n'",
          launchctl:
            'printf \'%s\\n\' "$*" >> "$LAUNCHCTL_LOG"\nif [ "$1" = bootout ] && [[ "$2" = *.worker ]]; then touch "$LAUNCHCTL_LOG.stopped"; fi\nif [ "$1" = print ]; then\n  if [[ "$2" = *.worker ]] && [ -f "$LAUNCHCTL_LOG.stopped" ]; then exit 1; fi\n  echo \'state = running\'\nfi\nif [ "$1" = bootstrap ] && [[ "$3" = *.worker.plist ]]; then rm -f "$LAUNCHCTL_LOG.stopped"; fi',
          curl: "exit 0",
          sleep: "exit 0",
          nginx: rollback ? "exit 0" : "exit 1",
          // Never touch the real local Postgres container from a unit test.
          docker: 'cat >> "$GRANTS_FILE"',
        }))
          writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
        const result = spawnSync(
          "bash",
          ["deploy/local/activate.sh", ...(rollback ? ["--rollback"] : [])],
          {
            env: {
              ...process.env,
              HOME: root,
              LOCAL_ROOT: local,
              NODE_BIN: process.execPath,
              NGINX_BIN: join(bin, "nginx"),
              PATH: `${bin}:${process.env.PATH}`,
              RELEASE: "new",
              GRANTS_FILE: grants,
              LAUNCHCTL_LOG: launchctlLog,
              OTEL_EXPORTER_OTLP_ENDPOINT: rollback ? "" : "http://127.0.0.1:14318",
            },
            encoding: "utf8",
          },
        );
        if (rollback) {
          assert.equal(result.status, 0, result.stderr);
          assert.equal(existsSync(grants), false);
          const workerCommands = readFileSync(launchctlLog, "utf8")
            .split("\n")
            .filter((line) => line.includes("local.v2.worker") && !line.startsWith("print "));
          assert.equal(workerCommands.length, 2);
          assert.match(workerCommands[0], /^bootout gui\/\d+\/local\.v2\.worker$/);
          assert.match(workerCommands[1], /^bootstrap gui\/\d+ .*\/local\.v2\.worker\.plist$/);
        } else {
          assert.notEqual(result.status, 0, result.stdout);
          assert.match(result.stderr, /restoring previous code/);
          assert.match(
            readFileSync(grants, "utf8"),
            /ON admin\.backoffice_users, admin\.banners, admin\.notices TO admin_app;/,
          );
        }
        for (const dir of releaseDirs) {
          assert.equal(
            execFileSync("readlink", [join(dir, "current")], { encoding: "utf8" }).trim(),
            "old",
          );
          assert.equal(
            execFileSync("readlink", [join(dir, "previous")], { encoding: "utf8" }).trim(),
            rollback ? "new" : "old",
          );
        }
        assert.equal(
          readFileSync(opsEnv, "utf8"),
          rollback ? 'OTEL_EXPORTER_OTLP_ENDPOINT=""\n' : priorEndpoint,
        );
        const installed = rollback ? "PREVIOUS" : "CURRENT";
        const previous = rollback ? "CURRENT" : "PREVIOUS";
        assert.equal(readFileSync(join(envdir, "bff.env"), "utf8"), `${installed}_RUNTIME=1\n`);
        assert.equal(
          readFileSync(join(envdir, "migrator.env"), "utf8"),
          `${installed}_MIGRATOR=1\n`,
        );
        assert.equal(
          readFileSync(join(adminEnv, "admin-api.env"), "utf8"),
          `DEPLOY_ENV=test\n${installed}_ADMIN=1\n`,
        );
        assert.equal(
          readFileSync(join(adminEnv, "previous-admin-api.env"), "utf8"),
          `DEPLOY_ENV=test\n${previous}_ADMIN=1\n`,
        );
        assert.equal(existsSync(join(local, ".release-lock")), false);
      }),
  );
}
