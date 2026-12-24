import { randomUUID } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq, sql } from "drizzle-orm";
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
import { agentCredentials, agents, auditLog, entitlements } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP device booking integration: container runtime unavailable.");
}

describe.skipIf(!available)("Device booking through the BFF and the Core simulator", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  const agentId = randomUUID();
  const otherId = randomUUID();
  const noAepsId = randomUUID();
  const tpin = "135790";
  const config = testConfig();
  let cookie: string;
  let otherCookie: string;
  let noAepsCookie: string;
  let loseDispatchResponse = false;
  const address = {
    recipient: "Ravi Fictional",
    line1: "12 Sample Street",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "411001",
  };
  const order = { modelId: "rd-scan", quantity: 1, address, total: 194_700 };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    database = createDatabase(config);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    await database.db.execute(sql`CREATE DATABASE devices_sim`);
    const simUrl = new URL(config.DATABASE_URL);
    simUrl.pathname = "/devices_sim";
    await migrateSimulator(simUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simUrl.href,
      SIM_OPENING_BALANCE: 1_000_000,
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
          method: (init?.method ?? "GET") as "GET" | "POST",
          headers: Object.fromEntries(new Headers(init?.headers)),
          payload: typeof init?.body === "string" ? init.body : undefined,
        });
        if (
          loseDispatchResponse &&
          init?.method === "POST" &&
          url.pathname.endsWith("/dispatches") &&
          result.statusCode === 201
        ) {
          loseDispatchResponse = false;
          throw new Error("Simulated response loss after dispatch commit");
        }
        return new Response(result.body, {
          status: result.statusCode,
          headers: { "content-type": "application/json" },
        });
      },
    });
    const ids = [agentId, otherId, noAepsId];
    await database.db.insert(agents).values(
      ids.map((id, index) => ({
        id,
        mobile: `999900003${index}`,
        name: `Device agent ${index}`,
        status: "active" as const,
        role: id === agentId ? "distributor" : "agent",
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
    await database.db.insert(entitlements).values([
      { agentId, serviceCode: "aeps", enabled: true },
      { agentId: otherId, serviceCode: "aeps", enabled: true },
      { agentId: noAepsId, serviceCode: "recharge", enabled: true },
    ]);
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    const cookieFor = async (id: string) =>
      `__Host-sid=${(await sessions.create(id, "active")).id}`;
    cookie = await cookieFor(agentId);
    otherCookie = await cookieFor(otherId);
    noAepsCookie = await cookieFor(noAepsId);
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

  const headers = (session: string, key?: string) => ({
    cookie: session,
    origin: config.PORTAL_ORIGIN,
    "x-requested-with": "portal",
    ...(key ? { "idempotency-key": key } : {}),
  });
  const get = (url: string, session = cookie) => app.inject({ url, headers: { cookie: session } });
  const book = (key = randomUUID(), body: object = { ...order, tpin }, session = cookie) =>
    app.inject({
      method: "POST",
      url: "/portal/devices/v1/bookings",
      headers: headers(session, key),
      payload: body,
    });

  it("lists the catalogue for AePS agents only", async () => {
    const catalogue = await get("/portal/devices/v1/catalogue");
    expect(catalogue.statusCode).toBe(200);
    expect(catalogue.json().items.map(({ id }: { id: string }) => id)).toContain("rd-scan");
    const denied = await get("/portal/devices/v1/catalogue", noAepsCookie);
    expect([denied.statusCode, denied.json().code]).toEqual([403, "SERVICE_NOT_ENABLED"]);
    expect((await book(randomUUID(), { ...order, tpin }, noAepsCookie)).statusCode).toBe(403);
  });

  it("books with a TPIN, replays by key, rejects a changed body and audits without the address", async () => {
    const key = randomUUID();
    const created = await book(key);
    expect(created.statusCode).toBe(201);
    const booking = created.json();
    expect(booking).toMatchObject({ status: "booked", total: 194_700, address });
    const replay = await book(key);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().id).toBe(booking.id);
    const conflict = await book(key, { ...order, quantity: 2, total: 389_400, tpin });
    expect([conflict.statusCode, conflict.json().code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    const concurrent = randomUUID();
    const pair = await Promise.all([book(concurrent), book(concurrent)]);
    expect(pair.map((r) => r.statusCode).sort()).toContain(201);
    expect(pair.every((r) => [200, 201, 409].includes(r.statusCode))).toBe(true);
    const rows = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "device.booking.created"));
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(rows)).not.toContain("Sample Street");
  });

  it("checks the TPIN and Core business rules before spending", async () => {
    expect((await book(randomUUID(), { ...order, tpin: "000000" })).statusCode).toBe(422);
    expect((await book(randomUUID(), order)).json().code).toBe("TPIN_REQUIRED");
    const unavailable = await book(randomUUID(), {
      ...order,
      modelId: "rd-desk",
      total: 295_000,
      tpin,
    });
    expect([unavailable.statusCode, unavailable.json().code]).toEqual([409, "DEVICE_UNAVAILABLE"]);
    const repriced = await book(randomUUID(), { ...order, total: 1, tpin });
    expect(repriced.json().code).toBe("DEVICE_PRICE_CHANGED");
    expect((await book(randomUUID(), { ...order, quantity: 11, tpin })).statusCode).toBe(422);
  });

  it("tracks dispatch and keeps bookings private to their agent", async () => {
    const booking = (await book()).json();
    const detail = await get(`/portal/devices/v1/bookings/${booking.id}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json().events.map(({ status }: { status: string }) => status)).toEqual([
      "booked",
    ]);
    expect((await get(`/portal/devices/v1/bookings/${booking.id}`, otherCookie)).statusCode).toBe(
      404,
    );
    const advanced = await simulator.inject({
      method: "POST",
      url: simulatorControlPaths.deviceDispatch,
      payload: { agentId, id: booking.id, status: "delivered" },
    });
    expect(advanced.statusCode).toBe(204);
    const delivered = (await get(`/portal/devices/v1/bookings/${booking.id}`)).json();
    expect(delivered).toMatchObject({ status: "delivered", courier: "Simulator Courier" });
    expect(delivered.events.map(({ status }: { status: string }) => status)).toEqual([
      "booked",
      "dispatched",
      "delivered",
    ]);
    const page = (await get("/portal/devices/v1/bookings?limit=2")).json();
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).not.toBeNull();
    expect((await get("/portal/devices/v1/bookings", otherCookie)).json().items).toEqual([]);
  });
  it("resolves an uncertain dispatch by key, requires fresh TPIN on replay and keeps shipping details out of audit", async () => {
    const seeded = await simulator.inject({
      method: "POST",
      url: simulatorControlPaths.subAgentsSeed,
      payload: { agentId, networkFixture: { id: otherId, mobile: "9999000031" } },
    });
    expect(seeded.statusCode).toBe(204);
    const lookup = await app.inject({
      method: "POST",
      url: "/portal/devices/v1/dispatch-recipients/lookup",
      headers: headers(cookie),
      payload: { mobile: "9999000031" },
    });
    expect(lookup.json()).toMatchObject({ id: otherId, name: "Ready Agent" });
    const booking = await book();
    expect(booking.json().status).toBe("booked");
    const payload = {
      bookingId: booking.json().id,
      recipientId: otherId,
      shippingDetails: "Delivery to fixture office",
      quantity: 1,
    };
    const dispatch = (key: string, proof?: string) =>
      app.inject({
        method: "POST",
        url: "/portal/devices/v1/dispatches",
        headers: headers(cookie, key),
        payload: { ...payload, ...(proof && { tpin: proof }) },
      });
    const key = randomUUID();
    loseDispatchResponse = true;
    const pending = await dispatch(key, tpin);
    expect(pending.statusCode).toBe(202);
    const found = await get(`/portal/devices/v1/dispatches/by-key/${key}`);
    expect(found.json().dispatch).toMatchObject(payload);
    const dispatchId = found.json().dispatch.id;
    expect((await dispatch(key)).json().code).toBe("TPIN_REQUIRED");
    expect((await dispatch(key, "000000")).statusCode).toBe(422);
    const replay = await dispatch(key, tpin);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().id).toBe(dispatchId);
    const exhausted = await dispatch(randomUUID(), tpin);
    expect(exhausted.json()).toMatchObject({
      code: "DEVICE_DISPATCH_QUANTITY_UNAVAILABLE",
      fieldErrors: { quantity: expect.any(String) },
    });
    const list = await get("/portal/devices/v1/dispatches");
    expect(list.json().items).toEqual([expect.objectContaining({ id: dispatchId })]);
    expect((await get("/portal/devices/v1/dispatches", otherCookie)).statusCode).toBe(403);
    const audit = await database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, agentId), eq(auditLog.action, "device.dispatch.created")));
    expect(audit.filter((row) => row.requestId === pending.json().requestId)).toHaveLength(1);
    expect(audit.find((row) => row.requestId === pending.json().requestId)?.meta).toMatchObject({
      dispatchId,
      bookingId: payload.bookingId,
      quantity: 1,
    });
    expect(JSON.stringify(audit)).not.toContain(payload.shippingDetails);
  });
});
