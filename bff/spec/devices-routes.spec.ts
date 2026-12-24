import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
} from "../src/core/contract/client.js";
import { registerDeviceRoutes } from "../src/modules/devices/routes.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { auditLog, idempotencyKeys, moneySubmissions } from "../src/platform/db-schema.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { testConfig } from "./helpers.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const key = "00000000-0000-4000-8000-0000000000aa";
const address = {
  recipient: "Ravi Fictional",
  line1: "12 Sample Street",
  city: "Pune",
  state: "Maharashtra",
  postalCode: "411001",
};
const model = {
  id: "rd-scan",
  name: "RD Fingerprint Scanner",
  kind: "rd",
  price: 150_000,
  deposit: 0,
  subscription: null,
  gst: 27_000,
  total: 177_000,
  available: true,
};
const booking = {
  id: "00000000-0000-4000-8000-0000000000bb",
  model,
  quantity: 1,
  total: 177_000,
  status: "booked",
  createdAt: "2026-11-21T09:00:00.000Z",
  courier: null,
  trackingNumber: null,
  dispatchedAt: null,
  deliveredAt: null,
  payment: { id: "x", state: "success", reason: null },
  address,
  events: [{ status: "booked", at: "2026-11-21T09:00:00.000Z" }],
};
const body = { modelId: "rd-scan", quantity: 1, address, total: 177_000, tpin: "123456" };

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup(
  options: {
    aeps?: boolean;
    required?: string[];
    stored?: unknown;
    blockedUntil?: Date;
    role?: string;
  } = {},
) {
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
  const database = {
    db: {
      select: () => ({
        from: () => ({
          where: () => ({ limit: async () => (options.stored ? [options.stored] : []) }),
        }),
      }),
      update: () => ({ set: () => ({ where: async () => undefined }) }),
      transaction: async (run: (t: typeof tx) => Promise<void>) => run(tx),
      delete: () => ({ where: vi.fn().mockResolvedValue(undefined) }),
    },
  };
  const core = {
    listDeviceCatalogue: vi.fn().mockResolvedValue({ items: [model] }),
    createDeviceBooking: vi.fn().mockResolvedValue({ booking, replayed: false }),
    listDeviceBookings: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    getDeviceBooking: vi.fn().mockResolvedValue(booking),
    listDeviceSubscriptions: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    lookupDispatchRecipient: vi.fn().mockResolvedValue({ id: agentId, name: "Fixture Recipient" }),
    listDeviceDispatches: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    getDeviceDispatch: vi.fn(),
    dispatchDevices: vi.fn(),
  };
  const factors = {
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      profile: {
        role: options.role ?? "agent",
        required: options.required ?? [],
        moneyBlockedUntil: options.blockedUntil ?? null,
        entitlements: [{ serviceCode: "aeps", enabled: options.aeps ?? true }],
      },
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
      registerDeviceRoutes(api, {
        core,
        factors,
        redis,
        database,
        config: testConfig(),
      } as unknown as Parameters<typeof registerDeviceRoutes>[1]),
    { prefix: "/portal/devices/v1" },
  );
  return { core, factors, redis, inserted };
}
const post = (
  payload: unknown = body,
  headers: Record<string, string> = { "idempotency-key": key },
) =>
  app.inject({
    method: "POST",
    url: "/portal/devices/v1/bookings",
    headers,
    payload: payload as object,
  });

describe("device routes", () => {
  it("reads the catalogue and bookings for AePS agents without caching", async () => {
    const { core } = await setup();
    const catalogue = await app.inject("/portal/devices/v1/catalogue");
    expect(catalogue.statusCode).toBe(200);
    expect(catalogue.headers["cache-control"]).toBe("no-store");
    expect((await app.inject("/portal/devices/v1/bookings?limit=5")).statusCode).toBe(200);
    expect(core.listDeviceBookings).toHaveBeenCalledWith(agentId, { limit: 5 }, expect.anything());
    expect((await app.inject(`/portal/devices/v1/bookings/${booking.id}`)).json().id).toBe(
      booking.id,
    );
    expect((await app.inject("/portal/devices/v1/bookings/bad id")).statusCode).toBe(422);
  });

  it("lists subscription status for agents and gates dispatch by distributor role", async () => {
    const { core } = await setup();
    expect((await app.inject("/portal/devices/v1/subscriptions")).json()).toEqual({
      items: [],
      nextCursor: null,
    });
    const denied = await app.inject("/portal/devices/v1/dispatches");
    expect([denied.statusCode, denied.json().code]).toEqual([403, "DEVICE_DISPATCH_FORBIDDEN"]);
    expect(core.listDeviceDispatches).not.toHaveBeenCalled();
  });

  it("validates dispatch fields and looks up recipients without TPIN", async () => {
    const { core, factors } = await setup({ role: "distributor" });
    const lookup = await app.inject({
      method: "POST",
      url: "/portal/devices/v1/dispatch-recipients/lookup",
      payload: { mobile: "9999000001" },
    });
    expect(lookup.json()).toEqual({ id: agentId, name: "Fixture Recipient" });
    const bad = await app.inject({
      method: "POST",
      url: "/portal/devices/v1/dispatches",
      headers: { "idempotency-key": key },
      payload: {
        bookingId: booking.id,
        recipientId: agentId,
        shippingDetails: "",
        quantity: 0,
        tpin: "123",
      },
    });
    expect(bad.statusCode).toBe(422);
    expect(Object.keys(bad.json().fieldErrors).sort()).toEqual([
      "quantity",
      "shippingDetails",
      "tpin",
    ]);
    expect(factors.verifyTpin).not.toHaveBeenCalled();
    expect(core.dispatchDevices).not.toHaveBeenCalled();
  });

  it("recovers a pending dispatch by key and verifies fresh TPIN before replaying", async () => {
    const { requestHash } = await import("../src/platform/idempotency.js");
    const input = {
      bookingId: booking.id,
      recipientId: agentId,
      shippingDetails: "Fixture office",
      quantity: 1,
    };
    const stored = {
      operation: "device.dispatch.created",
      requestHash: requestHash(input),
      resourceId: "00000000-0000-4000-8000-0000000000cc",
    };
    const dispatch = {
      ...input,
      id: stored.resourceId,
      device: model.name,
      recipientName: "Fixture Recipient",
      status: "recorded",
      createdAt: booking.createdAt,
    };
    const { core, factors, inserted } = await setup({ role: "distributor", stored });
    const send = (tpin?: string) =>
      app.inject({
        method: "POST",
        url: "/portal/devices/v1/dispatches",
        headers: { "idempotency-key": key },
        payload: { ...input, tpin },
      });
    core.dispatchDevices.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
    expect((await send("123456")).json()).toMatchObject({
      status: "pending",
      requestId: expect.any(String),
    });
    core.getDeviceDispatch.mockResolvedValueOnce(dispatch);
    const found = await app.inject(`/portal/devices/v1/dispatches/by-key/${key}`);
    expect(found.json().dispatch).toMatchObject(dispatch);
    factors.verifyTpin.mockRejectedValueOnce(
      new ApplicationError(422, "TPIN_REQUIRED", "TPIN required", { reason: "TEST_TPIN_REQUIRED" }),
    );
    expect((await send()).json().code).toBe("TPIN_REQUIRED");
    expect(core.dispatchDevices).toHaveBeenCalledTimes(1);
    core.dispatchDevices.mockResolvedValueOnce({ dispatch, replayed: true });
    expect((await send("654321")).statusCode).toBe(200);
    expect(factors.verifyTpin.mock.calls.map((args) => args[1])).toEqual([
      "123456",
      undefined,
      "654321",
    ]);
    expect(core.dispatchDevices).toHaveBeenLastCalledWith(
      agentId,
      { ...input, clientRef: stored.resourceId },
      expect.anything(),
    );
    expect(inserted).toHaveLength(0);
  });

  it("requires the AePS entitlement", async () => {
    const { core } = await setup({ aeps: false });
    for (const response of [await app.inject("/portal/devices/v1/catalogue"), await post()])
      expect([response.statusCode, response.json().code]).toEqual([403, "SERVICE_NOT_ENABLED"]);
    expect(core.listDeviceCatalogue).not.toHaveBeenCalled();
  });

  it("books after the TPIN check, records the key and audit, and omits the address from audit", async () => {
    const { core, factors, inserted } = await setup();
    const response = await post();
    expect(response.statusCode).toBe(201);
    expect(factors.verifyTpin).toHaveBeenCalledWith(
      expect.anything(),
      "123456",
      expect.anything(),
      key,
    );
    const sent = core.createDeviceBooking.mock.calls[0]![0];
    expect(sent).toMatchObject({ agentId, modelId: "rd-scan", total: 177_000 });
    expect(sent).not.toHaveProperty("tpin");
    expect(inserted.map(([table]) => table)).toEqual([idempotencyKeys, auditLog, moneySubmissions]);
    expect(JSON.stringify(inserted.map(([, value]) => value))).not.toContain("Sample Street");
    expect(inserted[2]![1]).toMatchObject({ id: sent.clientRef, agentId });
  });

  it("rejects bad input and money guards before Core", async () => {
    const { core, factors } = await setup();
    expect((await post(body, {})).statusCode).toBe(422);
    expect((await post({ ...body, quantity: 0 })).statusCode).toBe(422);
    expect((await post({ ...body, extra: 1 })).statusCode).toBe(422);
    factors.verifyTpin.mockRejectedValueOnce(
      new ApplicationError(422, "TPIN_REQUIRED", "TPIN required", { reason: "TEST_TPIN_REQUIRED" }),
    );
    expect((await post({ ...body, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
    expect(core.createDeviceBooking).not.toHaveBeenCalled();
  });

  it("blocks writes during setup and the money cooldown, and rate limits", async () => {
    const setupResult = await setup({ required: ["tpin_setup"] });
    expect((await post()).json().code).toBe("TPIN_SETUP_REQUIRED");
    expect((await app.inject("/portal/devices/v1/catalogue")).statusCode).toBe(200);
    await app.close();
    await setup({ blockedUntil: new Date(Date.now() + 60_000) });
    const blocked = await post();
    expect([blocked.statusCode, blocked.json().code]).toEqual([403, "MONEY_COOLDOWN"]);
    expect(blocked.headers["retry-after"]).toBeDefined();
    await app.close();
    const limited = await setup();
    limited.redis.eval.mockResolvedValue(10_000);
    const response = await app.inject("/portal/devices/v1/catalogue");
    expect([response.statusCode, response.headers["retry-after"]]).toEqual([429, "30"]);
    expect(setupResult.core.createDeviceBooking).not.toHaveBeenCalled();
  });

  it("maps Core rejections, frees the key, and keeps it on 503", async () => {
    const { core } = await setup();
    core.createDeviceBooking.mockRejectedValueOnce(new CoreProblemError(409, "DEVICE_UNAVAILABLE"));
    const rejected = await post();
    expect([rejected.statusCode, rejected.json().code]).toEqual([409, "DEVICE_UNAVAILABLE"]);
    core.createDeviceBooking.mockRejectedValueOnce(
      new CoreProblemError(409, "DEVICE_PRICE_CHANGED"),
    );
    expect((await post()).json().code).toBe("DEVICE_PRICE_CHANGED");
    core.createDeviceBooking.mockRejectedValueOnce(new CoreUnavailableError("circuit_open"));
    const unavailable = await post();
    expect([unavailable.statusCode, unavailable.headers["retry-after"]]).toEqual([503, "1"]);
    core.getDeviceBooking.mockRejectedValueOnce(
      new CoreProblemError(404, "DEVICE_BOOKING_NOT_FOUND"),
    );
    expect((await app.inject(`/portal/devices/v1/bookings/${booking.id}`)).statusCode).toBe(404);
  });

  it("replays a stored key with the stored client reference and rejects a changed body", async () => {
    const { requestHash } = await import("../src/platform/idempotency.js");
    const input = { modelId: body.modelId, quantity: body.quantity, address, total: body.total };
    const stored = {
      operation: "device.booking.created",
      requestHash: requestHash(input),
      resourceId: "00000000-0000-4000-8000-0000000000cc",
    };
    const { core, inserted } = await setup({ stored });
    const replay = await post();
    expect(replay.statusCode).toBe(200);
    expect(core.createDeviceBooking.mock.calls[0]![0].clientRef).toBe(stored.resourceId);
    expect(inserted).toHaveLength(0);
    const changed = await post({ ...body, quantity: 2, total: 354_000 });
    expect([changed.statusCode, changed.json().code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
  });
});
