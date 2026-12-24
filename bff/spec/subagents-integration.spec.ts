import { randomUUID } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";
import { createDatabase } from "../src/platform/db.js";
import { agentCredentials, agents, auditLog } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sub-agent integration: container runtime unavailable.");
}

describe.skipIf(!available)("Sub-agent management through the BFF and the Core simulator", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  const distributorId = randomUUID();
  const rivalId = randomUUID();
  const agentId = randomUUID();
  const tpin = "135790";
  const config = testConfig();
  const cookies = new Map<string, string>();
  const input = {
    mobile: "9811100001",
    firstName: "Meera",
    lastName: "Sample",
    address: "12 Sample Street, Pune",
    state: "MH",
    pinCode: "411001",
  };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    database = createDatabase(config);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    await database.db.execute(sql`CREATE DATABASE subagents_sim`);
    const simUrl = new URL(config.DATABASE_URL);
    simUrl.pathname = "/subagents_sim";
    await migrateSimulator(simUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simUrl.href,
      LOG_LEVEL: "silent",
      DEPLOY_ENV: "test",
      SIM_RESOLVE_INTERVAL_MS: 3_600_000,
    });
    simulator = await buildSimulator(simConfig, { store: createSimulatorStore(simConfig) });
    const core = createHttpCoreClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const result = await simulator.inject({
          url: url.pathname + url.search,
          method: (init?.method ?? "GET") as "GET" | "POST" | "PUT",
          headers: Object.fromEntries(new Headers(init?.headers)),
          payload: typeof init?.body === "string" ? init.body : undefined,
        });
        return new Response(result.body, {
          status: result.statusCode,
          headers: { "content-type": "application/json" },
        });
      },
    });
    const ids = [distributorId, rivalId, agentId];
    await database.db.insert(agents).values(
      ids.map((id, index) => ({
        id,
        mobile: `999900005${index}`,
        name: `Sub-agent manager ${index}`,
        status: "active" as const,
        role: id === agentId ? "agent" : "distributor",
      })),
    );
    const tpinHash = await hash(tpin);
    await database.db.insert(agentCredentials).values(
      ids.map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash,
        mustChange: false,
      })),
    );
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    for (const id of ids) cookies.set(id, `__Host-sid=${(await sessions.create(id, "active")).id}`);
    for (const id of [distributorId, rivalId])
      await simulator.inject({
        method: "POST",
        url: simulatorControlPaths.subAgentsSeed,
        payload: { agentId: id },
      });
    app = await buildApp(config, { database, redis, core });
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    await simulator?.close();
    redis?.disconnect();
    await database?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const headers = (id: string, key?: string) => ({
    cookie: cookies.get(id)!,
    origin: config.PORTAL_ORIGIN,
    "x-requested-with": "portal",
    ...(key ? { "idempotency-key": key } : {}),
  });
  const get = (url: string, id = distributorId) => app.inject({ url, headers: headers(id) });
  const send = (
    method: "POST" | "PUT",
    url: string,
    payload: object,
    id = distributorId,
    key: string = randomUUID(),
  ) => app.inject({ method, url, headers: headers(id, key), payload });
  const create = (body: object = { ...input, tpin }, id = distributorId, key?: string) =>
    send("POST", "/portal/subagents/v1", body, id, key);
  const list = async (query = "", id = distributorId) =>
    (await get(`/portal/subagents/v1${query}`, id)).json().items as Array<{
      id: string;
      name: string;
      status: string;
    }>;

  it("requires a session and the distributor role", async () => {
    expect((await app.inject("/portal/subagents/v1")).statusCode).toBe(401);
    for (const response of [
      await get("/portal/subagents/v1", agentId),
      await get("/portal/subagents/v1/states", agentId),
      await create({ ...input, tpin }, agentId),
    ])
      expect([response.statusCode, response.json().code]).toEqual([403, "SUBAGENT_NOT_MANAGER"]);
  });

  it("lists, searches and reads the seeded sub-agents with masked mobiles", async () => {
    const page = await get("/portal/subagents/v1?limit=2");
    expect(page.statusCode).toBe(200);
    expect(page.json().items).toHaveLength(2);
    expect(page.json().nextCursor).toEqual(expect.any(String));
    expect(page.json().items[0].mobileMasked).toMatch(/^X{6}\d{4}$/);
    expect(JSON.stringify(page.json())).not.toMatch(/\b9\d{9}\b/);
    expect(await list("?search=chitra")).toHaveLength(1);
    expect(await list("?status=pending")).toHaveLength(1);
    const [first] = await list();
    const detail = await get(`/portal/subagents/v1/${first!.id}`);
    expect(detail.json()).toMatchObject({ name: "Asha Fictional", managerLimit: 10_000_000 });
    const states = await get("/portal/subagents/v1/states");
    expect(states.json().items.length).toBeGreaterThan(30);
  });

  it("creates with a TPIN, replays by key, rejects a changed body and audits without PII", async () => {
    const key = randomUUID();
    const created = await create({ ...input, tpin }, distributorId, key);
    expect(created.statusCode).toBe(201);
    const subAgent = created.json();
    expect(subAgent).toMatchObject({ status: "pending", mobileMasked: "XXXXXX0001" });
    const replay = await create({ ...input, tpin }, distributorId, key);
    expect([replay.statusCode, replay.json().id]).toEqual([200, subAgent.id]);
    const conflict = await create({ ...input, firstName: "Other", tpin }, distributorId, key);
    expect([conflict.statusCode, conflict.json().code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    const concurrent = randomUUID();
    const body = { ...input, mobile: "9811100003", tpin };
    const pair = await Promise.all([
      create(body, distributorId, concurrent),
      create(body, distributorId, concurrent),
    ]);
    expect(pair.map((r) => r.statusCode).sort()).toContain(201);
    expect(pair.every((r) => [200, 201, 409].includes(r.statusCode))).toBe(true);
    const rows = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "subagent.created"));
    expect(rows.length).toBeGreaterThanOrEqual(2);
    const text = JSON.stringify(rows);
    for (const personal of ["9811100001", "Meera", "Sample Street", "411001", tpin])
      expect(text).not.toContain(personal);
  });

  it("checks the TPIN and maps Core rules before changing anything", async () => {
    expect((await create({ ...input, mobile: "9811100004", tpin: "000000" })).statusCode).toBe(422);
    expect((await create({ ...input, mobile: "9811100004" })).json().code).toBe("TPIN_REQUIRED");
    const taken = await create({ ...input, tpin });
    expect([taken.statusCode, taken.json().code]).toEqual([409, "SUBAGENT_MOBILE_REGISTERED"]);
    const rival = await create({ ...input, tpin }, rivalId);
    expect(rival.json().code).toBe("SUBAGENT_MOBILE_REGISTERED");
    const fresh = { ...input, mobile: "9811100005", tpin };
    expect((await create({ ...fresh, state: "ZZ" })).json().code).toBe("SUBAGENT_STATE_INVALID");
    expect((await create({ ...fresh, pinCode: "411000" })).json().code).toBe(
      "SUBAGENT_PIN_INVALID",
    );
    expect((await create({ ...fresh, pinCode: "41" })).statusCode).toBe(422);
    const freed = randomUUID();
    await create({ ...fresh, state: "ZZ" }, distributorId, freed);
    expect((await create(fresh, distributorId, freed)).statusCode).toBe(201);
  });

  it("deactivates and reactivates, and locks pending sub-agents", async () => {
    const [active] = await list("?status=active");
    const off = await send("PUT", `/portal/subagents/v1/${active!.id}/status`, {
      status: "inactive",
      reason: "Left the team",
      tpin,
    });
    expect([off.statusCode, off.json().status]).toEqual([200, "inactive"]);
    const key = randomUUID();
    const on = await send(
      "PUT",
      `/portal/subagents/v1/${active!.id}/status`,
      { status: "active", tpin },
      distributorId,
      key,
    );
    expect(on.json().status).toBe("active");
    const [pending] = await list("?status=pending");
    const locked = await send("PUT", `/portal/subagents/v1/${pending!.id}/status`, {
      status: "active",
      tpin,
    });
    expect([locked.statusCode, locked.json().code]).toEqual([409, "SUBAGENT_STATUS_LOCKED"]);
    const wrongTpin = await send("PUT", `/portal/subagents/v1/${active!.id}/status`, {
      status: "inactive",
      tpin: "000000",
    });
    expect(wrongTpin.statusCode).toBe(422);
    expect((await get(`/portal/subagents/v1/${active!.id}`)).json().status).toBe("active");
    // Replaying the first key after a newer change must not undo it.
    const off2 = await send(
      "PUT",
      `/portal/subagents/v1/${active!.id}/status`,
      { status: "inactive", tpin },
      distributorId,
      key,
    );
    expect([off2.statusCode, off2.json().code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    const rows = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "subagent.status.set"));
    expect(JSON.stringify(rows)).not.toContain("Left the team");
  });

  it("updates services and limit within the manager's own", async () => {
    // Earlier tests used most of the per-minute write budget.
    await redis.del(`rl:subagents:write:${distributorId}`);
    const [asha] = await list("?search=asha");
    const url = `/portal/subagents/v1/${asha!.id}/services`;
    const ok = await send("PUT", url, {
      services: [
        { code: "bbps", enabled: false },
        { code: "aeps", enabled: true },
      ],
      limit: 4_000_000,
      tpin,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ enabledServices: ["recharge", "aeps"], limit: 4_000_000 });
    const notAllowed = await send("PUT", url, {
      services: [{ code: "settlement", enabled: true }],
      tpin,
    });
    expect([notAllowed.statusCode, notAllowed.json().code]).toEqual([
      422,
      "SUBAGENT_SERVICE_NOT_ALLOWED",
    ]);
    const high = await send("PUT", url, {
      services: [{ code: "recharge", enabled: true }],
      limit: 10_000_001,
      tpin,
    });
    expect([high.statusCode, high.json().code]).toEqual([422, "SUBAGENT_LIMIT_TOO_HIGH"]);
    expect((await send("PUT", url, { services: [], tpin })).statusCode).toBe(422);
    expect(
      (await send("PUT", url, { services: [{ code: "recharge", enabled: true }] })).json().code,
    ).toBe("TPIN_REQUIRED");
    const after = await get(`/portal/subagents/v1/${asha!.id}`);
    expect(after.json().enabledServices).toEqual(["recharge", "aeps"]);
  });

  it("keeps sub-agents private to their manager", async () => {
    const [mine] = await list();
    const read = await get(`/portal/subagents/v1/${mine!.id}`, rivalId);
    expect([read.statusCode, read.json().code]).toEqual([404, "SUBAGENT_NOT_FOUND"]);
    const write = await send(
      "PUT",
      `/portal/subagents/v1/${mine!.id}/status`,
      { status: "inactive", tpin },
      rivalId,
    );
    expect([write.statusCode, write.json().code]).toEqual([404, "SUBAGENT_NOT_FOUND"]);
    expect((await get(`/portal/subagents/v1/${randomUUID()}`)).statusCode).toBe(404);
    expect((await list("", rivalId)).some(({ id }) => id === mine!.id)).toBe(false);
  });

  it("rate limits writes per agent", async () => {
    await redis.set(`rl:subagents:write:${rivalId}`, "1000", "EX", 60);
    const limited = await create({ ...input, mobile: "9811100009", tpin }, rivalId);
    expect([limited.statusCode, limited.json().code]).toEqual([429, "RATE_LIMITED"]);
    expect(limited.headers["retry-after"]).toBeDefined();
  });
});
