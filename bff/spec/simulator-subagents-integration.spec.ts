import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import {
  subAgentDetailSchema,
  subAgentPageSchema,
  subAgentStatesSchema,
} from "../src/core/contract/subagents.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
  console.warn("SKIP simulator sub-agent integration: Docker/container runtime is unavailable.");
}

describe.skipIf(!dockerAvailable)("simulator sub-agent management", () => {
  let container: StartedPostgreSqlContainer;
  let app: Awaited<ReturnType<typeof buildSimulator>>;
  const input = {
    mobile: "9811100001",
    firstName: "Meera",
    lastName: "Sample",
    address: "12 Sample Street, Pune",
    state: "MH",
    pinCode: "411001",
  };

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    const config = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: url,
      NODE_ENV: "test",
      DEPLOY_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_RESOLVE_INTERVAL_MS: 600_000,
    });
    app = await buildSimulator(config, { store: createSimulatorStore(config) });
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  const base = (agentId: string) => `/v1/agents/${agentId}/subagents`;
  const seed = async (body: object) =>
    (await app.inject({ method: "POST", url: simulatorControlPaths.subAgentsSeed, payload: body }))
      .statusCode;
  const manager = async (extra: object = {}) => {
    const agentId = randomUUID();
    expect(await seed({ agentId, ...extra })).toBe(204);
    return agentId;
  };
  const list = async (agentId: string, query = "") =>
    subAgentPageSchema.parse((await app.inject(`${base(agentId)}${query}`)).json());
  const create = (agentId: string, body: object = input, clientRef = randomUUID()) =>
    app.inject({
      method: "POST",
      url: base(agentId),
      headers: { "idempotency-key": clientRef },
      payload: { ...body, clientRef },
    });
  const code = (response: { json: () => { code: string } }) => response.json().code;

  it("lists the states and refuses agents that are not managers", async () => {
    const stranger = randomUUID();
    const states = subAgentStatesSchema.parse(
      (await app.inject(`${base(stranger)}/states`)).json(),
    );
    expect(states.items).toContainEqual({ code: "MH", name: "Maharashtra" });
    expect(states.items.length).toBeGreaterThan(30);
    for (const response of [
      await app.inject(base(stranger)),
      await create(stranger),
      await app.inject(`${base(stranger)}/${randomUUID()}`),
    ])
      expect([response.statusCode, code(response)]).toEqual([403, "SUBAGENT_NOT_MANAGER"]);
  });

  it("seeds four sub-agents, masks mobiles and pages newest first", async () => {
    const agentId = await manager();
    const all = await list(agentId);
    expect(all.items.map(({ status }) => status)).toEqual([
      "active",
      "active",
      "inactive",
      "pending",
    ]);
    for (const item of all.items) expect(item.mobileMasked).toMatch(/^X{6}\d{4}$/);
    expect(all.items[0]).toMatchObject({
      name: "Asha Fictional",
      enabledServices: ["recharge", "bbps"],
    });
    const first = await list(agentId, "?limit=3");
    expect([first.items.length, first.nextCursor === null]).toEqual([3, false]);
    const second = await list(agentId, `?limit=3&cursor=${first.nextCursor}`);
    expect([second.items.length, second.nextCursor]).toEqual([1, null]);
    expect([...first.items, ...second.items]).toEqual(all.items);
    expect((await list(agentId, "?status=inactive")).items.map(({ name }) => name)).toEqual([
      "Chitra Demo",
    ]);
    expect((await list(agentId, "?search=BHARAT")).items).toHaveLength(1);
    expect((await list(agentId, "?search=0004")).items.map(({ name }) => name)).toEqual([
      "Dev Pending",
    ]);
    expect((await list(agentId, "?search=%25")).items).toHaveLength(0);
    const bad = await app.inject(`${base(agentId)}?cursor=nope`);
    expect([bad.statusCode, code(bad)]).toEqual([422, "VALIDATION_ERROR"]);
  });

  it("creates idempotently, then rejects duplicates and invalid addresses", async () => {
    const agentId = await manager();
    const clientRef = randomUUID();
    const created = await create(agentId, input, clientRef);
    expect(created.statusCode).toBe(201);
    const detail = subAgentDetailSchema.parse(created.json());
    expect(detail).toMatchObject({
      name: "Meera Sample",
      mobileMasked: "XXXXXX0001",
      status: "pending",
      limit: 0,
      managerLimit: 10_000_000,
      state: { code: "MH", name: "Maharashtra" },
    });
    expect(detail.services.every(({ enabled }) => !enabled)).toBe(true);
    const replay = await create(agentId, input, clientRef);
    expect([replay.statusCode, replay.json().id]).toEqual([200, detail.id]);
    const conflict = await create(agentId, { ...input, firstName: "Other" }, clientRef);
    expect([conflict.statusCode, code(conflict)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    const duplicate = await create(agentId);
    expect([duplicate.statusCode, code(duplicate)]).toEqual([409, "SUBAGENT_MOBILE_REGISTERED"]);
    const otherManager = await manager();
    expect(code(await create(otherManager))).toBe("SUBAGENT_MOBILE_REGISTERED");
    const fresh = { ...input, mobile: "9811100002" };
    expect(code(await create(agentId, { ...fresh, state: "ZZ" }))).toBe("SUBAGENT_STATE_INVALID");
    const pin = await create(agentId, { ...fresh, pinCode: "411000" });
    expect([pin.statusCode, code(pin)]).toEqual([422, "SUBAGENT_PIN_INVALID"]);
    const mismatch = await app.inject({
      method: "POST",
      url: base(agentId),
      headers: { "idempotency-key": randomUUID() },
      payload: { ...fresh, clientRef: randomUUID() },
    });
    expect([mismatch.statusCode, code(mismatch)]).toEqual([422, "VALIDATION_ERROR"]);
    const malformed = await create(agentId, { ...fresh, mobile: "123" });
    expect(malformed.statusCode).toBe(422);
    expect((await list(agentId)).items).toHaveLength(5);
  });

  it("activates and deactivates, and locks pending sub-agents", async () => {
    const agentId = await manager();
    const [active, , inactive, pending] = (await list(agentId)).items;
    const put = (id: string, path: string, payload: object) =>
      app.inject({ method: "PUT", url: `${base(agentId)}/${id}/${path}`, payload });
    const off = await put(active!.id, "status", { status: "inactive", reason: "Left" });
    expect([off.statusCode, off.json().status]).toEqual([200, "inactive"]);
    expect((await put(active!.id, "status", { status: "inactive" })).statusCode).toBe(200);
    expect((await put(inactive!.id, "status", { status: "active" })).json().status).toBe("active");
    const locked = await put(pending!.id, "status", { status: "active" });
    expect([locked.statusCode, code(locked)]).toEqual([409, "SUBAGENT_STATUS_LOCKED"]);
    expect((await put(active!.id, "status", { status: "pending" })).statusCode).toBe(422);
    const missing = await put(randomUUID(), "status", { status: "active" });
    expect([missing.statusCode, code(missing)]).toEqual([404, "SUBAGENT_NOT_FOUND"]);
  });

  it("switches services within the manager's own and caps the limit", async () => {
    const agentId = await manager({ limit: 3_000_000, services: ["recharge", "bbps", "aeps"] });
    const [asha] = (await list(agentId)).items;
    const put = (payload: object, id = asha!.id) =>
      app.inject({ method: "PUT", url: `${base(agentId)}/${id}/services`, payload });
    const updated = await put({
      services: [
        { code: "bbps", enabled: false },
        { code: "aeps", enabled: true },
      ],
      limit: 3_000_000,
    });
    expect(updated.statusCode).toBe(200);
    const detail = subAgentDetailSchema.parse(updated.json());
    expect(detail.enabledServices).toEqual(["recharge", "aeps"]);
    expect(detail).toMatchObject({ limit: 3_000_000, managerLimit: 3_000_000 });
    expect(detail.services.map(({ code }) => code)).toEqual(["recharge", "bbps", "aeps"]);
    const keepLimit = subAgentDetailSchema.parse(
      (await put({ services: [{ code: "recharge", enabled: false }] })).json(),
    );
    expect([keepLimit.enabledServices, keepLimit.limit]).toEqual([["aeps"], 3_000_000]);
    const notAllowed = await put({ services: [{ code: "settlement", enabled: true }] });
    expect([notAllowed.statusCode, code(notAllowed)]).toEqual([
      422,
      "SUBAGENT_SERVICE_NOT_ALLOWED",
    ]);
    const tooHigh = await put({
      services: [{ code: "recharge", enabled: true }],
      limit: 3_000_001,
    });
    expect([tooHigh.statusCode, code(tooHigh)]).toEqual([422, "SUBAGENT_LIMIT_TOO_HIGH"]);
    const unchanged = subAgentDetailSchema.parse(
      (await app.inject(`${base(agentId)}/${asha!.id}`)).json(),
    );
    expect(unchanged.enabledServices).toEqual(["aeps"]);
    expect((await put({ services: [] })).statusCode).toBe(422);
    expect(code(await put({ services: [{ code: "recharge", enabled: true }] }, randomUUID()))).toBe(
      "SUBAGENT_NOT_FOUND",
    );
  });

  it("hides another manager's sub-agents as not found", async () => {
    const owner = await manager();
    const rival = await manager();
    const [mine] = (await list(owner)).items;
    const read = await app.inject(`${base(rival)}/${mine!.id}`);
    expect([read.statusCode, code(read)]).toEqual([404, "SUBAGENT_NOT_FOUND"]);
    const write = await app.inject({
      method: "PUT",
      url: `${base(rival)}/${mine!.id}/status`,
      payload: { status: "inactive" },
    });
    expect([write.statusCode, code(write)]).toEqual([404, "SUBAGENT_NOT_FOUND"]);
    expect((await list(rival)).items.some(({ id }) => id === mine!.id)).toBe(false);
  });

  it("reseeds idempotently and clears with the reset control", async () => {
    const agentId = await manager();
    const before = (await list(agentId)).items.map(({ name }) => name);
    expect(await seed({ agentId })).toBe(204);
    expect((await list(agentId)).items.map(({ name }) => name)).toEqual(before);
    expect(
      (await app.inject({ method: "POST", url: simulatorControlPaths.reset })).statusCode,
    ).toBe(204);
    expect((await app.inject(base(agentId))).statusCode).toBe(403);
  });
});
