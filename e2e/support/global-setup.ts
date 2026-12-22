import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { localSecrets } from "./local-deploy";

const root = resolve(__dirname, "../..");
const bff = resolve(root, "bff");
const exec = promisify(execFile);
const portal = "http://127.0.0.1:4200";
// 3101 keeps the container BFF clear of a running local deployment (3001/3002).
const api = "http://127.0.0.1:3101";
// 3202 keeps the simulator clear of the dev simulator (3201).
const sim = "http://127.0.0.1:3202";

async function waitFor(url: string, child?: ChildProcess, timeout = 120_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (child && (child.exitCode !== null || child.signalCode !== null))
      throw new Error(`Process exited while waiting for ${url}`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return;
    } catch {
      /* server still starting */
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

export default async function globalSetup() {
  if (process.env.E2E_TARGET === "local-deploy") {
    const credentials = await localSecrets("fixtures.env.enc");
    for (const name of ["TEST_FIXTURE_PASSWORD", "TEST_FIXTURE_PIN", "TEST_FIXTURE_TPIN"]) {
      if (!credentials[name]) throw new Error(`Missing ${name} in local fixture secrets`);
      process.env[name] = credentials[name];
    }
    // Start from freshly reset fixtures, as the container target does.
    await exec("bash", [resolve(root, "deploy/local/fixtures.sh"), "--reset"], {
      timeout: 120_000,
    });
    process.env.E2E_FIXTURES_PROVISIONED = "true";
    return;
  }
  if (process.env.E2E_TARGET === "test-server") {
    for (const name of [
      "E2E_BASE_URL",
      "E2E_API_URL",
      "E2E_INBOX_SSH",
      "TEST_FIXTURE_PASSWORD",
      "TEST_FIXTURE_PIN",
      "TEST_FIXTURE_TPIN",
    ]) {
      if (!process.env[name]) throw new Error(`${name} is required for test-server`);
    }
    await waitFor(`${process.env.E2E_API_URL}/readyz`);
    return;
  }
  if (process.env.E2E_TARGET && process.env.E2E_TARGET !== "local")
    throw new Error("Unknown E2E_TARGET");
  const suffix = randomUUID().slice(0, 8);
  const pgName = `rudra-e2e-pg-${suffix}`;
  const redisName = `rudra-e2e-redis-${suffix}`;
  const containers: string[] = [];
  const children: ChildProcess[] = [];
  const docker = async (...args: string[]) =>
    (await exec("docker", args, { maxBuffer: 1024 * 1024 })).stdout.trim();
  const cleanup = async () => {
    for (const child of children.reverse()) {
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        try {
          process.kill(-child.pid, "SIGTERM");
        } catch {
          /* already stopped */
        }
      }
    }
    await Promise.all(containers.reverse().map((name) => docker("rm", "-f", name).catch(() => {})));
  };
  const run = async (command: string, args: string[], cwd = bff) => {
    return (
      await exec(command, args, { cwd, env: process.env, timeout: 120_000, maxBuffer: 1024 * 1024 })
    ).stdout;
  };
  const start = (command: string, args: string[], cwd: string) => {
    const child = spawn(command, args, { cwd, env: process.env, detached: true, stdio: "inherit" });
    child.on("error", () => {});
    children.push(child);
    return child;
  };
  try {
    // Do not attach to an existing service: the fixture reset requires disposable databases.
    for (const url of [portal, `${api}/healthz`, `${sim}/healthz`]) {
      try {
        await fetch(url, { signal: AbortSignal.timeout(1000) });
        throw new Error(`Port already in use: ${url}`);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("Port already")) throw error;
      }
    }
    containers.push(pgName);
    await docker(
      "run",
      "-d",
      "--rm",
      "--name",
      pgName,
      "-e",
      "POSTGRES_PASSWORD=fictional-e2e",
      "-e",
      "POSTGRES_DB=portal_e2e",
      "-p",
      "127.0.0.1::5432",
      "postgres:16",
    );
    containers.push(redisName);
    await docker("run", "-d", "--rm", "--name", redisName, "-p", "127.0.0.1::6379", "redis:7");
    const port = async (name: string, internal: string) => {
      const value = await docker("port", name, internal);
      const match = /:(\d+)$/.exec(value);
      if (!match) throw new Error(`Could not find mapped port for ${name}`);
      return match[1];
    };
    const pgPort = await port(pgName, "5432/tcp");
    const redisPort = await port(redisName, "6379/tcp");
    const deadline = Date.now() + 60_000;
    while (true) {
      try {
        await docker("exec", pgName, "pg_isready", "-U", "postgres", "-d", "portal_e2e");
        break;
      } catch {
        if (Date.now() > deadline) throw new Error("Postgres did not become ready");
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    await docker("exec", pgName, "createdb", "-U", "postgres", "core_sim_e2e");
    Object.assign(process.env, {
      NODE_ENV: "development",
      DEPLOY_ENV: "test",
      TEST_AUTH_ENABLED: "true",
      OTP_RESEND_SECONDS: "2",
      PORTAL_ORIGIN: portal,
      HOST: "127.0.0.1",
      PORT: "3101",
      DATABASE_URL: `postgres://postgres:fictional-e2e@127.0.0.1:${pgPort}/portal_e2e`,
      REDIS_URL: `redis://127.0.0.1:${redisPort}`,
      // 9411 keeps the worker metrics clear of a running local deployment (9401).
      WORKER_METRICS_PORT: "9411",
      SIM_PORT: "3202",
      SIM_DATABASE_URL: `postgres://postgres:fictional-e2e@127.0.0.1:${pgPort}/core_sim_e2e`,
      CORE_BASE_URL: sim,
      SESSION_PEPPER: "fictional-e2e-session-pepper-32-characters",
      DATA_KEY_V1: "11".repeat(32),
      SESSION_PEPPER_CURRENT_VERSION: "1",
      DATA_KEY_CURRENT_VERSION: "1",
      IDENTITY_PEPPER_V1: "fictional-e2e-identity-pepper-32-characters",
      IDENTITY_PEPPER_CURRENT_VERSION: "1",
      TEST_FIXTURE_PASSWORD: "fictional-fixture-password",
      TEST_FIXTURE_PIN: "246810",
      TEST_FIXTURE_TPIN: "864209",
      E2E_API_URL: api,
      CHOKIDAR_USEPOLLING: "true",
      WATCHPACK_POLLING: "true",
      LOG_LEVEL: "warn",
    });
    await run("node", ["--import", "tsx", "scripts/migrate.ts"]);
    await run("node", ["--import", "tsx", "scripts/sim-migrate.ts"]);
    const simulator = start("node", ["--import", "tsx", "src/simulator.ts"], bff);
    await waitFor(`${sim}/readyz`, simulator);
    const provisioned = await run("node", [
      "--import",
      "tsx",
      "src/tools/test-agents.ts",
      "--reset",
    ]);
    for (const name of ["first-login", "ready", "pin-locked", "tpin-cooldown", "disabled"]) {
      if (!provisioned.includes(`${name}: created`))
        throw new Error(`Fixture not provisioned: ${name}`);
    }
    process.env.E2E_FIXTURES_PROVISIONED = "true";
    const server = start("node", ["--import", "tsx", "src/server.ts"], bff);
    await waitFor(`${api}/readyz`, server);
    start("node", ["--import", "tsx", "src/worker.ts"], bff);
    const shell = start("pnpm", ["start:v2"], root);
    await waitFor(portal, shell);
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
