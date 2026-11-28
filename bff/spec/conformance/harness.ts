import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, expect } from "vitest";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import postgres from "postgres";
import type { z } from "zod";
import { coreProblemSchema } from "../../src/core/contract/schemas.js";
import { loadSimulatorConfig } from "../../src/core/simulator/config.js";
import { compareCoreOpenApi } from "../compare-core-openapi.js";
import { createContractHttp } from "../core-contract-http.js";

export const externalUrl = process.env.CORE_CONTRACT_BASE_URL;
export const openApiUrl = process.env.CORE_CONTRACT_OPENAPI_URL;

export let runtimeAvailable = true;
if (!externalUrl) {
  try {
    await getContainerRuntimeClient();
  } catch {
    runtimeAvailable = false;
    console.warn(
      "SKIP Core contract: container runtime is unavailable and no base URL was supplied.",
    );
  }
}

export function envVar(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function envJson<T>(name: string, fallback: T): T {
  const raw = envVar(name);
  return raw ? (JSON.parse(raw) as T) : fallback;
}

export function missingExternalEnv(...names: string[]): boolean {
  return Boolean(externalUrl) && names.some((name) => !envVar(name));
}

export function sandboxAgentId(): string {
  return envVar("CORE_CONTRACT_AGENT_ID") ?? randomUUID();
}

export function istToday(): string {
  return new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
}

export function istDaysAgo(days: number): string {
  return new Date(Date.now() + 19_800_000 - days * 86_400_000).toISOString().slice(0, 10);
}

async function assertServedCoreOpenApi(http: ReturnType<typeof createContractHttp>) {
  const url = URL.parse(openApiUrl!);
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    throw new Error("CORE_CONTRACT_OPENAPI_URL must be a full HTTP(S) URL.");
  }
  const response = await http.fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    throw new Error(`Core OpenAPI request returned HTTP ${response.status}.`);
  }

  const published = JSON.parse(
    readFileSync(new URL("../../../contracts/core-api/openapi.json", import.meta.url), "utf8"),
  );
  const { missing, extra, changed } = compareCoreOpenApi(published, await response.json());
  const report = [
    ...missing.map((operation) => `Missing operation: ${operation}`),
    ...extra.map((operation) => `Extra operation: ${operation}`),
    ...changed.map(
      ({ operation, part, compatible }) =>
        `Changed ${part}: ${operation} (${compatible ? "compatible" : "incompatible"})`,
    ),
  ].join("\n");
  if (missing.length || changed.some(({ compatible }) => !compatible)) throw new Error(report);
  if (report) console.info(report);
}

export async function checkServedCoreOpenApi(env: NodeJS.ProcessEnv = process.env) {
  const http = createContractHttp(externalUrl ? env : undefined);
  try {
    await assertServedCoreOpenApi(http);
  } finally {
    await http.close();
  }
}

export function createConformanceHarness(options?: { closeHttpInSuite?: boolean }) {
  const http = createContractHttp(externalUrl ? process.env : undefined);
  let baseUrl = externalUrl ?? "";
  let container: StartedPostgreSqlContainer | undefined;
  let simulator: { url: string; close(): Promise<void> } | undefined;

  if (!options?.closeHttpInSuite) {
    afterAll(() => http.close());
  }

  beforeAll(async () => {
    if (externalUrl) return;
    container = await new PostgreSqlContainer("postgres:16").start();
    const { migrateSimulator } = await import("../../src/core/simulator/migrate.js");
    const { startSimulator } = await import("../../src/core/simulator/app.js");
    const databaseUrl = container.getConnectionUri();
    await migrateSimulator(databaseUrl);
    simulator = await startSimulator(
      loadSimulatorConfig({
        NODE_ENV: "test",
        DEPLOY_ENV: "test",
        LOG_LEVEL: "silent",
        SIM_DATABASE_URL: databaseUrl,
      }),
      { port: 0 },
    );
    baseUrl = simulator.url;
  });

  afterAll(async () => {
    try {
      await simulator?.close();
    } finally {
      try {
        await container?.stop();
      } finally {
        if (options?.closeHttpInSuite) http.close();
      }
    }
  });

  async function raw(path: string, init?: RequestInit) {
    return http.fetch(new URL(path, baseUrl), {
      ...init,
      headers: { "x-request-id": randomUUID(), ...init?.headers },
      signal: init?.signal ?? AbortSignal.timeout(15_000),
    });
  }

  async function call<T>(path: string, status: number, schema: z.ZodType<T>, init?: RequestInit) {
    const response = await raw(path, init);
    expect(response.status).toBe(status);
    if (status >= 400)
      expect(response.headers.get("content-type")).toContain("application/problem+json");
    return { body: schema.parse(await response.json()), response };
  }

  async function problemCode(path: string, status: number, init: RequestInit = {}) {
    return (await call(path, status, coreProblemSchema, init)).body.code;
  }

  function json(method: string, body?: object, headers?: Record<string, string>): RequestInit {
    return {
      method,
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    };
  }

  function post<T extends { clientRef: string }>(body: T, key = body.clientRef): RequestInit {
    return {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(body),
    };
  }

  function put<T extends { clientRef: string }>(body: T, key = body.clientRef): RequestInit {
    return {
      method: "PUT",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(body),
    };
  }

  async function eventually<T>(
    read: (signal: AbortSignal) => Promise<T>,
    done: (value: T) => boolean,
  ): Promise<T> {
    const deadline = Date.now() + 15_000;
    const signal = AbortSignal.timeout(15_000);
    while (Date.now() < deadline) {
      const value = await read(signal);
      if (done(value)) return value;
      await delay(Math.min(100, Math.max(0, deadline - Date.now())));
    }
    throw new Error("Core did not reach the expected state within 15 seconds");
  }

  async function control(path: string, body?: object) {
    const response = await raw(path, body ? json("POST", body) : { method: "POST" });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  }

  async function editDatabase(edit: (sql: ReturnType<typeof postgres>) => PromiseLike<unknown>) {
    if (!container) throw new Error("Simulator Postgres container is not running");
    const sql = postgres(container.getConnectionUri(), { max: 1 });
    try {
      await edit(sql);
    } finally {
      await sql.end();
    }
  }

  return {
    get baseUrl() {
      return baseUrl;
    },
    get container() {
      return container;
    },
    http,
    raw,
    call,
    problemCode,
    json,
    post,
    put,
    eventually,
    control,
    editDatabase,
  };
}
