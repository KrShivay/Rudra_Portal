import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { sql } from "drizzle-orm";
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
import { agentCredentials, agents, entitlements } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP refunds and commission integration: container runtime unavailable.");
}

describe.skipIf(!available)("Agent reports through Core and the BFF", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  let store: ReturnType<typeof createSimulatorStore>;
  const agentId = "00000000-0000-4000-8000-000000000001";
  const otherAgent = randomUUID();
  const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const start = new Date(`${day}T00:00:00+05:30`);
  const end = new Date(start.getTime() + 86_400_000);
  const range = `from=${day}&to=${day}`;
  let session: string;
  let otherSession: string;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    // The simulator uses separate tables. Use a separate database in the same container.
    await database.db.execute(sql`CREATE DATABASE agent_reports_sim`);
    const simUrl = new URL(config.DATABASE_URL);
    simUrl.pathname = "/agent_reports_sim";
    await migrateSimulator(simUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simUrl.href,
      LOG_LEVEL: "silent",
      DEPLOY_ENV: "test",
      SIM_RESOLVE_INTERVAL_MS: 600_000,
    });
    store = createSimulatorStore(simConfig);
    simulator = await buildSimulator(simConfig, { store });
    for (let i = 0; i < 2; i++) {
      const seeded = await simulator.inject({
        method: "POST",
        url: simulatorControlPaths.agentReportsSeed,
        payload: { agentId },
      });
      expect(seeded.statusCode).toBe(204);
    }
    const core = createHttpCoreClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const result = await simulator.inject({
          url: url.pathname + url.search,
          headers: Object.fromEntries(new Headers(init?.headers)),
        });
        return new Response(result.body, {
          status: result.statusCode,
          headers: result.headers as HeadersInit,
        });
      },
    });
    await database.db.insert(agents).values([
      { id: agentId, mobile: "9999000020", name: "Report agent", status: "active" },
      { id: otherAgent, mobile: "9999000021", name: "Other report agent", status: "active" },
    ]);
    await database.db.insert(agentCredentials).values(
      [agentId, otherAgent].map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash: "fixture-tpin",
        mustChange: false,
      })),
    );
    await database.db.insert(entitlements).values([
      { agentId, serviceCode: "recharge", enabled: true },
      { agentId, serviceCode: "bbps", enabled: true },
      { agentId: otherAgent, serviceCode: "recharge", enabled: true },
    ]);
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    session = `__Host-sid=${(await sessions.create(agentId, "active")).id}`;
    otherSession = `__Host-sid=${(await sessions.create(otherAgent, "active")).id}`;
    app = await buildApp(config, { database, redis, core });
  });

  afterAll(async () => {
    await app?.close();
    await simulator?.close();
    redis?.disconnect();
    await database?.close();
    await cache?.stop();
    await pg?.stop();
  });

  function get(url: string, cookie = session) {
    return app.inject({ url, headers: { cookie } });
  }

  it("paginates pending refunds, follows the wallet reversal and hides other agents' details", async () => {
    expect(await store.sql`select id from transactions where agent_id = ${agentId}`).toHaveLength(
      4,
    );
    await store.sql`update transactions set created_at = ${start} where agent_id = ${agentId}`;
    const first = await get(`/portal/transactions/v1/refunds?${range}&status=pending&limit=1`);
    expect(first.statusCode).toBe(200);
    expect(first.json().items).toHaveLength(1);
    expect(first.json().items[0]).toMatchObject({ service: "recharge", status: "pending" });
    const next = await get(
      `/portal/transactions/v1/refunds?${range}&status=pending&limit=1&cursor=${first.json().nextCursor}`,
    );
    expect(next.statusCode).toBe(200);
    expect(next.json().nextCursor).toBeNull();
    expect(next.json().items[0]?.id).not.toBe(first.json().items[0]?.id);
    expect((await get(`/portal/transactions/v1/refunds?${range}&cursor=bad`)).statusCode).toBe(422);
    expect(
      (await get(`/portal/transactions/v1/refunds?${range}`, otherSession)).json().items,
    ).toEqual([]);

    await store.resolveDue(new Date(Date.now() + 10_000));
    const settled = await get(`/portal/transactions/v1/refunds?${range}&status=reversed`);
    const id = settled.json().items[0]?.id;
    expect(id).toBeTruthy();
    const detail = await get(`/portal/transactions/v1/refunds/${id}`);
    const [credit] =
      await store.sql`select at from ledger_entries where transaction_id = ${id} and direction = 'credit' and narration = 'Reversal'`;
    expect(detail.json()).toMatchObject({
      amount: 24_914,
      creditedAt: credit!.at.toISOString(),
      refundReference: expect.stringMatching(/^SIM-RF-/),
      originalTransaction: { id, state: "reversed" },
    });
    const released = await get(`/portal/transactions/v1/refunds?${range}&status=released`);
    const held = await get(`/portal/transactions/v1/refunds/${released.json().items[0]?.id}`);
    expect(held.json()).toMatchObject({ creditedAt: null, refundReference: null });
    expect((await get(`/portal/transactions/v1/refunds/${id}`, otherSession)).statusCode).toBe(404);

    // Disabling the entitlement still leaves the agent's own refund list and detail readable.
    await database.db
      .update(entitlements)
      .set({ enabled: false })
      .where(sql`agent_id = ${agentId} and service_code = 'recharge'`);
    const disabledList = await get(`/portal/transactions/v1/refunds?${range}&service=recharge`);
    expect(disabledList.statusCode).toBe(200);
    expect(disabledList.json().items.length).toBeGreaterThan(0);
    expect((await get(`/portal/transactions/v1/refunds/${id}`)).statusCode).toBe(200);
    expect((await get(`/portal/transactions/v1/refunds/${id}`, otherSession)).statusCode).toBe(404);
    await database.db
      .update(entitlements)
      .set({ enabled: true })
      .where(sql`agent_id = ${agentId} and service_code = 'recharge'`);
  });

  it("counts earned commission before the exclusive upper IST boundary and filters other services", async () => {
    await store.sql`update transactions set completed_at = case when amount = 42000
      then ${start}::timestamptz else ${end}::timestamptz end
      where service = 'bbps' and agent_id = ${agentId}`;
    const earnings = await get(`/portal/commission/v1/commission/earnings?${range}`);
    expect(earnings.statusCode).toBe(200);
    expect(earnings.json()).toEqual({
      from: day,
      to: day,
      earned: 125,
      items: [{ service: "bbps", earned: 125, transactionCount: 1 }],
    });
    expect(
      (await get(`/portal/commission/v1/commission/earnings?${range}`, otherSession)).json(),
    ).toEqual({
      from: day,
      to: day,
      earned: 0,
      items: [],
    });
    expect((await get("/portal/commission/v1/commission/plan", otherSession)).json().items).toEqual(
      [expect.objectContaining({ service: "recharge" })],
    );
  });
});
