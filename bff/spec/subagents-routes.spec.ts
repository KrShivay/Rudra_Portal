import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoreProblemError, CoreUnavailableError } from "../src/core/contract/client.js";
import { registerSubAgentRoutes } from "../src/modules/subagents/routes.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { idempotencyKeys } from "../src/platform/db-schema.js";
import { requestHash } from "../src/platform/idempotency.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { testConfig } from "./helpers.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const subAgentId = "00000000-0000-4000-8000-000000000002";
const key = "00000000-0000-4000-8000-0000000000aa";
const input = {
  mobile: "9811100001",
  firstName: "Meera",
  lastName: "Sample",
  address: "12 Sample Street",
  state: "MH",
  pinCode: "411001",
};
const detail = {
  id: subAgentId,
  name: "Meera Sample",
  mobileMasked: "XXXXXX0001",
  status: "pending",
  createdAt: "2026-11-21T09:00:00.000Z",
  enabledServices: [],
  firstName: "Meera",
  lastName: "Sample",
  address: "12 Sample Street",
  state: { code: "MH", name: "Maharashtra" },
  pinCode: "411001",
  limit: 0,
  managerLimit: 10_000_000,
  services: [{ code: "recharge", name: "Recharge", enabled: false }],
};
const create = { ...input, tpin: "123456" };
const status = { status: "inactive", reason: "Left the team", tpin: "123456" };
const services = {
  services: [{ code: "recharge", enabled: true }],
  limit: 500_000,
  tpin: "123456",
};

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup(options: { role?: string; required?: string[]; stored?: unknown } = {}) {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  const inserted: Array<[unknown, unknown]> = [];
  const tx = {
    insert: (table: unknown) => ({ values: async (v: unknown) => void inserted.push([table, v]) }),
  };
  const deleteKey = vi.fn().mockResolvedValue(undefined);
  const database = {
    db: {
      select: () => ({
        from: () => ({
          where: () => ({ limit: async () => (options.stored ? [options.stored] : []) }),
        }),
      }),
      transaction: async (run: (t: typeof tx) => Promise<void>) => run(tx),
      delete: () => ({ where: deleteKey }),
    },
  };
  const core = {
    listSubAgentStates: vi.fn().mockResolvedValue({ items: [{ code: "MH", name: "Maharashtra" }] }),
    listSubAgents: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    createSubAgent: vi.fn().mockResolvedValue({ subAgent: detail, replayed: false }),
    getSubAgent: vi.fn().mockResolvedValue(detail),
    setSubAgentStatus: vi.fn().mockResolvedValue({ ...detail, status: "inactive" }),
    updateSubAgentServices: vi.fn().mockResolvedValue(detail),
  };
  const factors = {
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      profile: { role: options.role ?? "distributor", required: options.required ?? [] },
    }),
    verifyTpin: vi.fn().mockResolvedValue(undefined),
  };
  const redis = {
    eval: vi.fn().mockResolvedValue(1),
    ttl: vi.fn().mockResolvedValue(30),
    set: vi.fn().mockResolvedValue("OK"),
  };
  await app.register(
    async (api) =>
      registerSubAgentRoutes(api, {
        core,
        factors,
        redis,
        database,
        config: testConfig(),
      } as unknown as Parameters<typeof registerSubAgentRoutes>[1]),
    { prefix: "/portal/subagents/v1" },
  );
  return { core, factors, redis, inserted, deleteKey };
}
const headers = { "idempotency-key": key };
const post = (payload: unknown = create, h: Record<string, string> = headers) =>
  app.inject({
    method: "POST",
    url: "/portal/subagents/v1",
    headers: h,
    payload: payload as object,
  });
const put = (path: string, payload: unknown, h: Record<string, string> = headers) =>
  app.inject({
    method: "PUT",
    url: `/portal/subagents/v1/${subAgentId}/${path}`,
    headers: h,
    payload: payload as object,
  });

describe("sub-agent routes", () => {
  it("serves reads to distributors without caching", async () => {
    const { core } = await setup();
    const list = await app.inject("/portal/subagents/v1?limit=5&search=meera&status=active");
    expect(list.statusCode).toBe(200);
    expect(list.headers["cache-control"]).toBe("no-store");
    expect(core.listSubAgents).toHaveBeenCalledWith(
      agentId,
      { limit: 5, search: "meera", status: "active" },
      expect.anything(),
    );
    expect((await app.inject("/portal/subagents/v1/states")).json().items).toHaveLength(1);
    expect((await app.inject(`/portal/subagents/v1/${subAgentId}`)).json().id).toBe(subAgentId);
    expect((await app.inject("/portal/subagents/v1/bad id")).statusCode).toBe(422);
    expect((await app.inject("/portal/subagents/v1?limit=0")).statusCode).toBe(422);
  });

  it("refuses every route to other roles before Core", async () => {
    const { core } = await setup({ role: "agent" });
    for (const response of [
      await app.inject("/portal/subagents/v1"),
      await app.inject("/portal/subagents/v1/states"),
      await app.inject(`/portal/subagents/v1/${subAgentId}`),
      await post(),
      await put("status", status),
      await put("services", services),
    ])
      expect([response.statusCode, response.json().code]).toEqual([403, "SUBAGENT_NOT_MANAGER"]);
    expect(core.listSubAgents).not.toHaveBeenCalled();
    expect(core.createSubAgent).not.toHaveBeenCalled();
  });

  it("creates after the TPIN check, stores the key and audits without personal data", async () => {
    const { core, factors, inserted } = await setup();
    const response = await post();
    expect(response.statusCode).toBe(201);
    expect(factors.verifyTpin).toHaveBeenCalledWith(
      expect.anything(),
      "123456",
      expect.anything(),
      key,
    );
    const [calledAgent, sent] = core.createSubAgent.mock.calls[0]!;
    expect(calledAgent).toBe(agentId);
    expect(sent).toMatchObject({ ...input });
    expect(sent.clientRef).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent).not.toHaveProperty("tpin");
    expect(inserted[0]![0]).toBe(idempotencyKeys);
    expect(inserted).toHaveLength(2);
    const text = JSON.stringify(inserted.map(([, value]) => value));
    for (const personal of ["9811100001", "Meera", "Sample", "411001", "123456"])
      expect(text).not.toContain(personal);
    expect(text).toContain("subagent.created");
  });

  it("changes status and services with TPIN, key and a PII-free audit", async () => {
    const { core, factors, inserted } = await setup();
    const changed = await put("status", status);
    expect([changed.statusCode, changed.json().status]).toEqual([200, "inactive"]);
    expect(core.setSubAgentStatus).toHaveBeenCalledWith(
      agentId,
      subAgentId,
      { status: "inactive", reason: "Left the team" },
      expect.anything(),
    );
    expect((await put("services", services)).statusCode).toBe(200);
    expect(core.updateSubAgentServices).toHaveBeenCalledWith(
      agentId,
      subAgentId,
      { services: services.services, limit: 500_000 },
      expect.anything(),
    );
    expect(factors.verifyTpin).toHaveBeenCalledTimes(2);
    const text = JSON.stringify(inserted.map(([, value]) => value));
    expect(text).toContain("subagent.status.set");
    expect(text).toContain("subagent.services.updated");
    expect(text).toContain(subAgentId);
    expect(text).not.toContain("Left the team");
    expect(text).not.toContain("123456");
  });

  it("rejects bad input and a missing TPIN before Core", async () => {
    const { core, factors } = await setup();
    expect((await post(create, {})).statusCode).toBe(422);
    expect((await post({ ...create, mobile: "12345" })).statusCode).toBe(422);
    expect((await post({ ...create, extra: 1 })).statusCode).toBe(422);
    expect((await put("status", { ...status, status: "pending" })).statusCode).toBe(422);
    expect((await put("services", { ...services, services: [] })).statusCode).toBe(422);
    expect((await put("services", { ...services, limit: -5 })).statusCode).toBe(422);
    factors.verifyTpin.mockRejectedValueOnce(
      new ApplicationError(422, "TPIN_REQUIRED", "TPIN required", { reason: "TEST_TPIN_REQUIRED" }),
    );
    expect((await post({ ...create, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
    expect(core.createSubAgent).not.toHaveBeenCalled();
    expect(core.setSubAgentStatus).not.toHaveBeenCalled();
    expect(core.updateSubAgentServices).not.toHaveBeenCalled();
  });

  it("blocks writes during setup and rate limits per agent", async () => {
    const held = await setup({ required: ["tpin_setup"] });
    expect((await post()).json().code).toBe("TPIN_SETUP_REQUIRED");
    expect((await app.inject("/portal/subagents/v1")).statusCode).toBe(200);
    expect(held.core.createSubAgent).not.toHaveBeenCalled();
    await app.close();
    const limited = await setup();
    limited.redis.eval.mockResolvedValue(10_000);
    const response = await app.inject("/portal/subagents/v1");
    expect([response.statusCode, response.headers["retry-after"]]).toEqual([429, "30"]);
    expect((await post()).statusCode).toBe(429);
    expect(limited.core.createSubAgent).not.toHaveBeenCalled();
  });

  it("maps Core rejections, frees the key, and keeps a create key on 503", async () => {
    const { core, deleteKey } = await setup();
    for (const [code, status] of [
      ["SUBAGENT_MOBILE_REGISTERED", 409],
      ["SUBAGENT_STATE_INVALID", 422],
      ["SUBAGENT_PIN_INVALID", 422],
    ] as const) {
      core.createSubAgent.mockRejectedValueOnce(new CoreProblemError(status, code));
      const rejected = await post();
      expect([rejected.statusCode, rejected.json().code]).toEqual([status, code]);
    }
    expect(deleteKey).toHaveBeenCalledTimes(3);
    core.createSubAgent.mockRejectedValueOnce(new CoreUnavailableError("upstream_503", 3));
    const down = await post();
    expect([down.statusCode, down.json().code, down.headers["retry-after"]]).toEqual([
      503,
      "SERVICE_UNAVAILABLE",
      "3",
    ]);
    expect(deleteKey).toHaveBeenCalledTimes(3);
    core.updateSubAgentServices.mockRejectedValueOnce(
      new CoreProblemError(422, "SUBAGENT_LIMIT_TOO_HIGH"),
    );
    const high = await put("services", services);
    expect([high.statusCode, high.json().code]).toEqual([422, "SUBAGENT_LIMIT_TOO_HIGH"]);
    core.setSubAgentStatus.mockRejectedValueOnce(
      new CoreProblemError(409, "SUBAGENT_STATUS_LOCKED"),
    );
    expect((await put("status", status)).json().code).toBe("SUBAGENT_STATUS_LOCKED");
    core.setSubAgentStatus.mockRejectedValueOnce(new CoreUnavailableError("connect_failed"));
    expect((await put("status", status)).statusCode).toBe(503);
    expect(deleteKey).toHaveBeenCalledTimes(6);
    core.getSubAgent.mockRejectedValueOnce(new CoreProblemError(404, "SUBAGENT_NOT_FOUND"));
    expect((await app.inject(`/portal/subagents/v1/${subAgentId}`)).statusCode).toBe(404);
    core.getSubAgent.mockRejectedValueOnce(new CoreProblemError(500, "INTERNAL_ERROR"));
    expect((await app.inject(`/portal/subagents/v1/${subAgentId}`)).statusCode).toBe(503);
  });

  it("replays a create with the stored client reference and rejects a changed body", async () => {
    const stored = {
      operation: "subagent.created",
      requestHash: requestHash(input),
      resourceId: "00000000-0000-4000-8000-0000000000cc",
    };
    const { core, inserted } = await setup({ stored });
    const replay = await post();
    expect(replay.statusCode).toBe(200);
    expect(core.createSubAgent.mock.calls[0]![1].clientRef).toBe(stored.resourceId);
    expect(inserted).toHaveLength(0);
    const changed = await post({ ...create, firstName: "Other" });
    expect([changed.statusCode, changed.json().code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
  });

  it("answers a replayed status change with the current record instead of applying it again", async () => {
    const stored = {
      operation: "subagent.status.set",
      requestHash: requestHash({ id: subAgentId, status: "inactive", reason: "Left the team" }),
      resourceId: subAgentId,
    };
    const { core, inserted } = await setup({ stored });
    const replay = await put("status", status);
    expect(replay.statusCode).toBe(200);
    expect(core.setSubAgentStatus).not.toHaveBeenCalled();
    expect(core.getSubAgent).toHaveBeenCalledWith(agentId, subAgentId, expect.anything());
    expect(inserted).toHaveLength(0);
    const other = await put("status", { ...status, status: "active" });
    expect([other.statusCode, other.json().code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
  });

  it("allows one write per key at a time", async () => {
    const { core, redis } = await setup();
    redis.set.mockResolvedValue(null);
    const response = await post();
    expect([response.statusCode, response.json().code, response.headers["retry-after"]]).toEqual([
      409,
      "REQUEST_IN_PROGRESS",
      "1",
    ]);
    expect(core.createSubAgent).not.toHaveBeenCalled();
  });
});
