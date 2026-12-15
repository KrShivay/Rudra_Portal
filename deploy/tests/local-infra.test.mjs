import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = (name, args, env) =>
  spawnSync("bash", [resolve("deploy/local", name), ...args], {
    env: { ...process.env, ...env },
    encoding: "utf8",
  });

test("lifecycle dry runs need no services and create no local state", () => {
  const dir = mkdtempSync(join(tmpdir(), "local-infra-"));
  const root = join(dir, "root");
  try {
    for (const [name, args] of [
      ["up.sh", ["--dry-run"]],
      ["fixtures.sh", ["--dry-run", "--reset"]],
      ["status.sh", ["--dry-run"]],
      ["down.sh", ["--dry-run", "--purge", "--yes"]],
    ]) {
      const result = script(name, args, { LOCAL_ROOT: root });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /DRY RUN/);
      assert.equal(existsSync(root), false);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("purge requires explicit confirmation and reserved ports are rejected", () => {
  assert.notEqual(script("down.sh", ["--dry-run", "--purge"]).status, 0);
  assert.notEqual(script("down.sh", ["--dry-run", "--yes"]).status, 0);
  for (const env of [{ PG_PORT: "5432" }, { REDIS_PORT: "6379" }, { PG_PORT: "56379" }]) {
    assert.notEqual(script("up.sh", ["--dry-run"], env).status, 0);
  }
  assert.notEqual(script("up.sh", ["--dry-run"], { API_DOMAIN: "external.example" }).status, 0);
});

test("all lifecycle scripts parse with bash", () => {
  for (const name of ["up.sh", "down.sh", "status.sh", "fixtures.sh"]) {
    execFileSync("bash", ["-n", resolve("deploy/local", name)]);
  }
});

test("local and development Redis require noeviction", () => {
  const up = readFileSync(resolve("deploy/local/up.sh"), "utf8");
  const compose = readFileSync(resolve("docker-compose.dev.yml"), "utf8");
  assert.match(up, /maxmemory 256mb\\nmaxmemory-policy noeviction/);
  assert.match(up, /redis-cli CONFIG SET maxmemory-policy noeviction/);
  assert.match(up, /save ""\\nmaxmemory 256mb/);
  assert.match(up, /redis-cli CONFIG SET save ""/);
  assert.match(compose, /"--save",\s*""/);
  assert.match(compose, /"--maxmemory",\s*"256mb",\s*"--maxmemory-policy",\s*"noeviction"/);
});

test("simulator lifecycle is gated from production and visible in dry runs", () => {
  for (const name of ["up.sh", "deploy.sh", "activate.sh"]) {
    const result = script(name, ["--dry-run"], { DEPLOY_ENV: "production", RELEASE: "test" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /forbidden in production/);
  }
  assert.match(script("up.sh", ["--dry-run"]).stdout, /coresim/);
  assert.match(script("status.sh", ["--dry-run"]).stdout, /127\.0\.0\.1:3201\/readyz/);
});

test("local ops scrapes loopback processes and forwards the optional endpoint to BFF and worker", () => {
  const read = (path) => readFileSync(resolve("deploy", path), "utf8");
  const prometheus = read("ops/prometheus.yml");
  for (const port of [3001, 3002, 3301, 9401])
    assert.match(prometheus, new RegExp(String.raw`host\.docker\.internal:${port}"`));
  const compose = read("ops/compose.yml");
  const ports = [...compose.matchAll(/- "([^"]+:[0-9]+:[0-9]+)"/g)].map(([, port]) => port);
  assert.equal(ports.length, 5);
  for (const port of ports) assert.match(port, /^127\.0\.0\.1:/);
  const wrapper = read("local/launchd/run.sh");
  const tracingOverrides = wrapper
    .split("\n")
    .filter((line) => line.includes("runtime/local/otel.env"));
  assert.equal(tracingOverrides.length, 2);
  assert.ok(tracingOverrides[0].trim().startsWith("bff)"));
  assert.ok(tracingOverrides[1].trim().startsWith("worker)"));
  const activation = read("local/activate.sh");
  assert.match(activation, /mv -f "\$work\/new-otel.env" "\$runtime\/local\/otel.env"/);
  assert.match(activation, /restore_env otel "\$runtime\/local"/);
});

test("Loki, Alloy redaction, Grafana log/trace links, and opt-in Sentry are wired", () => {
  const read = (path) => readFileSync(resolve("deploy", path), "utf8");
  const compose = read("ops/compose.yml");
  assert.match(compose, /image:\s*grafana\/loki:\d+\.\d+\.\d+/);
  assert.match(compose, /image:\s*grafana\/alloy:v\d+\.\d+\.\d+/);
  assert.doesNotMatch(compose, /sentry/i);
  assert.match(compose, /OPS_LOG_DIR/);

  const loki = read("ops/loki.yml");
  assert.match(loki, /retention_period:\s*168h/);
  assert.match(loki, /retention_enabled:\s*true/);
  assert.match(loki, /allow_structured_metadata:\s*true/);

  const alloy = read("ops/alloy.alloy");
  assert.match(alloy, /authorization\|cookie\|token\|password\|tpin\|otp\|aadhaar\|pidData/);
  const redaction = alloy.match(/stage\.replace\s*\{\s*expression\s*=\s*"((?:[^"\\]|\\.)*)"/)?.[1];
  assert.ok(redaction, "Alloy redaction expression");
  const redact = new RegExp(JSON.parse(`"${redaction}"`).replace(/^\(\?i\)/, ""), "gi");
  const scrubbed = (key, value) =>
    `{"${key}":${JSON.stringify(value)}}`.replace(redact, (match, group) =>
      match.replace(group, '"[REDACTED]"'),
    );
  for (const key of [
    "authorization",
    "accessToken",
    "tpin",
    "pin",
    "newPin",
    "otp",
    "aadhaar",
    "pan",
    "panNumber",
    "pidData",
    "password",
  ])
    assert.equal(scrubbed(key, "secret-1"), `{"${key}":"[REDACTED]"}`, key);
  for (const key of ["spanId", "company", "mapping", "pincode", "shipping", "reason"])
    assert.equal(scrubbed(key, "keep"), `{"${key}":"keep"}`, key);
  const labelsBlock = alloy.match(/stage\.labels\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? "";
  for (const highCard of ["reqId", "requestId", "traceId", "code", "reason", "agentId", "route"]) {
    assert.doesNotMatch(labelsBlock, new RegExp(`\\b${highCard}\\b`));
  }
  assert.match(alloy, /stage\.structured_metadata/);

  const sources = read("ops/grafana/provisioning/datasources/sources.yml");
  assert.match(sources, /uid:\s*rudra-loki/);
  assert.match(sources, /datasourceUid:\s*rudra-jaeger/);
  assert.match(sources, /tracesToLogsV2:/);
  assert.match(sources, /datasourceUid:\s*rudra-loki/);

  const logsDash = JSON.parse(read("ops/grafana/dashboards/logs.json"));
  assert.equal(logsDash.uid, "rudra-logs");
  assert.ok(logsDash.templating.list.some((v) => v.name === "request_id"));

  execFileSync("bash", ["-n", resolve("deploy/ops/sentry/setup.sh")]);
});
