import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import postgres from "postgres";
import {
  deviceBookingDetailSchema,
  deviceBookingPageSchema,
  deviceCatalogueSchema,
} from "../src/core/contract/devices.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, resolveDue } from "../src/core/simulator/store.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
  console.warn("SKIP simulator device integration: Docker/container runtime is unavailable.");
}

describe.skipIf(!dockerAvailable)("simulator device booking", () => {
  let container: StartedPostgreSqlContainer;
  let client: ReturnType<typeof postgres>;
  let app: Awaited<ReturnType<typeof buildSimulator>>;
  let store: ReturnType<typeof createSimulatorStore>;
  const agentId = randomUUID();
  const address = {
    recipient: "Ravi Fictional",
    line1: "12 Sample Street",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "411001",
  };
  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    client = postgres(url);
    const config = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: url,
      NODE_ENV: "test",
      DEPLOY_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_OPENING_BALANCE: 1_000_000,
      SIM_RESOLVE_INTERVAL_MS: 600_000,
    });
    store = createSimulatorStore(config);
    app = await buildSimulator(config, { store });
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await client?.end();
    await container?.stop();
  });

  const body = (over: Record<string, unknown> = {}) => ({
    agentId,
    clientRef: randomUUID(),
    modelId: "rd-scan",
    quantity: 1,
    address,
    total: 194_700,
    deadline: new Date(Date.now() + 60_000).toISOString(),
    ...over,
  });
  const book = (payload: ReturnType<typeof body>) =>
    app.inject({
      method: "POST",
      url: "/v1/devices/bookings",
      headers: { "idempotency-key": payload.clientRef },
      payload,
    });
  const read = async (id: string) =>
    deviceBookingDetailSchema.parse(
      (await app.inject(`/v1/agents/${agentId}/devices/bookings/${id}`)).json(),
    );
  const control = (url: string, payload: unknown) =>
    app.inject({ method: "POST", url, payload: payload as object });

  it("serves the seeded catalogue", async () => {
    const catalogue = deviceCatalogueSchema.parse(
      (await app.inject("/v1/devices/catalogue")).json(),
    );
    expect(catalogue.items.map(({ id, available }) => [id, available])).toEqual([
      ["rd-scan", true],
      ["matm-pocket", true],
      ["rd-desk", false],
    ]);
  });

  it("books once, replays, debits the wallet and drives dispatch", async () => {
    const payload = body();
    const created = await book(payload);
    expect(created.statusCode).toBe(201);
    const booking = deviceBookingDetailSchema.parse(created.json());
    expect(booking).toMatchObject({
      status: "booked",
      payment: { state: "success" },
      courier: null,
    });
    expect(booking.events.map(({ status }) => status)).toEqual(["booked"]);
    const replay = await book(payload);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().id).toBe(booking.id);
    const conflict = await book({ ...payload, quantity: 2, total: 389_400 });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().code).toBe("IDEMPOTENCY_CONFLICT");
    const [wallet] = await client`select balance from wallets where agent_id=${agentId}`;
    expect(Number(wallet?.balance)).toBe(1_000_000 - 194_700);

    expect(
      (
        await control(simulatorControlPaths.deviceDispatch, {
          agentId,
          id: booking.id,
          status: "dispatched",
        })
      ).statusCode,
    ).toBe(204);
    const dispatched = await read(booking.id);
    expect(dispatched).toMatchObject({ status: "dispatched", courier: "Simulator Courier" });
    expect(dispatched.trackingNumber).toMatch(/^SIM-/);
    await control(simulatorControlPaths.deviceDispatch, {
      agentId,
      id: booking.id,
      status: "delivered",
    });
    const delivered = await read(booking.id);
    expect(delivered.status).toBe("delivered");
    expect(delivered.events.map(({ status }) => status)).toEqual([
      "booked",
      "dispatched",
      "delivered",
    ]);
    expect(delivered.deliveredAt).not.toBeNull();
  });

  it("rejects unknown, unavailable and repriced models without debiting", async () => {
    const [before] = await client`select balance from wallets where agent_id=${agentId}`;
    const results = await Promise.all([
      book(body({ modelId: "nope" })),
      book(body({ modelId: "rd-desk", total: 295_000 })),
      book(body({ total: 1 })),
    ]);
    expect(results.map((r) => [r.statusCode, r.json().code])).toEqual([
      [404, "DEVICE_NOT_FOUND"],
      [409, "DEVICE_UNAVAILABLE"],
      [409, "DEVICE_PRICE_CHANGED"],
    ]);
    const [after] = await client`select balance from wallets where agent_id=${agentId}`;
    expect(after?.balance).toEqual(before?.balance);
    const mismatch = await app.inject({
      method: "POST",
      url: "/v1/devices/bookings",
      headers: { "idempotency-key": randomUUID() },
      payload: body(),
    });
    expect(mismatch.statusCode).toBe(422);
  });

  it("records insufficient balance as a failed booking and keeps agents apart", async () => {
    const poor = randomUUID();
    await control("/_sim/wallets", { agentId: poor, balance: 100 });
    const payload = body({ agentId: poor });
    const failed = deviceBookingDetailSchema.parse((await book(payload)).json());
    expect(failed).toMatchObject({
      status: "failed",
      payment: { state: "failed", reason: { code: "INSUFFICIENT_BALANCE" } },
    });
    expect(
      (await app.inject(`/v1/agents/${agentId}/devices/bookings/${failed.id}`)).statusCode,
    ).toBe(404);
    expect(
      (
        await control(simulatorControlPaths.deviceDispatch, {
          agentId,
          id: failed.id,
          status: "dispatched",
        })
      ).statusCode,
    ).toBe(404);
  });

  it("follows pending and reversal scenarios and returns 503 when unavailable", async () => {
    await control("/_sim/scenarios", {
      service: "devices",
      agentId,
      scenario: "pending_success",
      remaining: 1,
      pendingMs: 0,
    });
    const pending = deviceBookingDetailSchema.parse((await book(body())).json());
    expect(pending).toMatchObject({ status: "pending", payment: { state: "pending" } });

    await control("/_sim/scenarios", {
      service: "devices",
      agentId,
      scenario: "reversal",
      remaining: 1,
      pendingMs: 500,
    });
    const reversed = deviceBookingDetailSchema.parse((await book(body())).json());
    expect(reversed.status).toBe("booked");
    await new Promise((resolve) => setTimeout(resolve, 700));
    await resolveDue(store, new Date());
    const settled = await read(reversed.id);
    expect(settled.events.map(({ status }) => status)).toEqual(["booked", "cancelled", "refunded"]);
    expect(settled.status).toBe("refunded");

    await control("/_sim/scenarios", {
      service: "devices",
      agentId,
      scenario: "unavailable",
      remaining: 1,
    });
    const unavailable = await book(body());
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.headers["retry-after"]).toBe("5");
  });

  it("lists newest first with a cursor", async () => {
    const first = deviceBookingPageSchema.parse(
      (await app.inject(`/v1/agents/${agentId}/devices/bookings?limit=2`)).json(),
    );
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = deviceBookingPageSchema.parse(
      (
        await app.inject(
          `/v1/agents/${agentId}/devices/bookings?limit=50&cursor=${first.nextCursor}`,
        )
      ).json(),
    );
    expect(second.items.length).toBeGreaterThan(0);
    expect(second.items.some(({ id }) => first.items.some((item) => item.id === id))).toBe(false);
    expect((await app.inject(`/v1/agents/${agentId}/devices/bookings?cursor=bad`)).statusCode).toBe(
      422,
    );
  });
});
