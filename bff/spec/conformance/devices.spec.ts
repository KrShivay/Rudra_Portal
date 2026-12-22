import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  deviceBookingDetailSchema,
  deviceBookingPageSchema,
  deviceCatalogueSchema,
} from "../../src/core/contract/devices.js";
import {
  deviceDispatchSchema,
  deviceDispatchPageSchema,
  deviceDispatchRecipientSchema,
  deviceSubscriptionPageSchema,
} from "../../src/core/contract/device-dispatch.js";
import { coreProblemSchema, walletSchema } from "../../src/core/contract/schemas.js";
import { simulatorControlPaths } from "../../src/core/contract/simulator-control.js";
import {
  createConformanceHarness,
  envVar,
  externalUrl,
  runtimeAvailable,
  sandboxAgentId,
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core Devices conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, control, json, post, problemCode, raw } = harness;
  const address = {
    recipient: "Ravi Fictional",
    line1: "12 Sample Street",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "411001",
  };

  it("lists the device catalogue and rejects invalid bookings, unknown/unavailable models and wrong prices", async () => {
    const agent = sandboxAgentId();
    const catalogue = (await call("/v1/devices/catalogue", 200, deviceCatalogueSchema)).body;
    expect(catalogue.items.length).toBeGreaterThan(0);
    const available =
      catalogue.items.find((item) => item.id === envVar("CORE_CONTRACT_DEVICE_MODEL")) ??
      catalogue.items.find((item) => item.available)!;

    const bookingBody = (overrides: Record<string, unknown> = {}) => ({
      agentId: agent,
      clientRef: randomUUID(),
      modelId: available.id,
      quantity: 1,
      address,
      total: available.total,
      deadline: new Date(Date.now() + 60_000).toISOString(),
      ...overrides,
    });

    expect(await problemCode("/v1/devices/bookings", 422, post(bookingBody(), randomUUID()))).toBe(
      "VALIDATION_ERROR",
    );
    expect(await problemCode("/v1/devices/bookings", 422, post(bookingBody({ quantity: 0 })))).toBe(
      "VALIDATION_ERROR",
    );
    expect(
      await problemCode(
        "/v1/devices/bookings",
        404,
        post(bookingBody({ modelId: "unknown-model" })),
      ),
    ).toBe("DEVICE_NOT_FOUND");
    expect(await problemCode("/v1/devices/bookings", 409, post(bookingBody({ total: 1 })))).toBe(
      "DEVICE_PRICE_CHANGED",
    );

    const unavailable = catalogue.items.find((item) => !item.available);
    if (unavailable) {
      expect(
        await problemCode(
          "/v1/devices/bookings",
          409,
          post(bookingBody({ modelId: unavailable.id, total: unavailable.total })),
        ),
      ).toBe("DEVICE_UNAVAILABLE");
    }

    expect(await problemCode(`/v1/agents/${agent}/devices/bookings?cursor=bad`, 422)).toBe(
      "VALIDATION_ERROR",
    );
    expect(await problemCode(`/v1/agents/${agent}/devices/bookings/${randomUUID()}`, 404)).toBe(
      "DEVICE_BOOKING_NOT_FOUND",
    );
  });

  it("books a device idempotently, enforces ownership and paginates bookings", async () => {
    const agent = sandboxAgentId();
    const other = randomUUID();
    const catalogue = (await call("/v1/devices/catalogue", 200, deviceCatalogueSchema)).body;
    const model =
      catalogue.items.find((item) => item.id === envVar("CORE_CONTRACT_DEVICE_MODEL")) ??
      catalogue.items.find((item) => item.available)!;

    const payload = {
      agentId: agent,
      clientRef: randomUUID(),
      modelId: model.id,
      quantity: 1,
      address,
      total: model.total,
      deadline: new Date(Date.now() + 60_000).toISOString(),
    };
    const created = (
      await call("/v1/devices/bookings", 201, deviceBookingDetailSchema, post(payload))
    ).body;
    expect(created.quantity).toBe(1);

    const replay = (
      await call("/v1/devices/bookings", 200, deviceBookingDetailSchema, post(payload))
    ).body;
    expect(replay.id).toBe(created.id);
    expect(
      await problemCode(
        "/v1/devices/bookings",
        409,
        post({ ...payload, quantity: 2, total: model.total * 2 }),
      ),
    ).toBe("IDEMPOTENCY_CONFLICT");

    expect(
      (
        await call(
          `/v1/agents/${agent}/devices/bookings/${created.id}`,
          200,
          deviceBookingDetailSchema,
        )
      ).body.id,
    ).toBe(created.id);
    expect(await problemCode(`/v1/agents/${other}/devices/bookings/${created.id}`, 404)).toBe(
      "DEVICE_BOOKING_NOT_FOUND",
    );

    await call(
      "/v1/devices/bookings",
      201,
      deviceBookingDetailSchema,
      post({ ...payload, clientRef: randomUUID() }),
    );
    const page1 = (
      await call(`/v1/agents/${agent}/devices/bookings?limit=1`, 200, deviceBookingPageSchema)
    ).body;
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = (
      await call(
        `/v1/agents/${agent}/devices/bookings?limit=1&cursor=${page1.nextCursor!}`,
        200,
        deviceBookingPageSchema,
      )
    ).body;
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0]!.id).not.toBe(page1.items[0]!.id);
  });

  describe.skipIf(Boolean(externalUrl))("Devices (simulator fixtures)", () => {
    it("pages subscription statuses and allocates each purchased device at most once", async () => {
      const agentId = randomUUID();
      const other = randomUUID();
      const recipientId = randomUUID();
      for (const id of [agentId, other])
        await control(simulatorControlPaths.subAgentsSeed, {
          agentId: id,
          ...(id === agentId && { networkFixture: { id: recipientId, mobile: "9999010440" } }),
        });
      const path = `/v1/agents/${agentId}/devices`;
      const subscriptions = (
        await call(`${path}/subscriptions?limit=1`, 200, deviceSubscriptionPageSchema)
      ).body;
      expect(subscriptions.items[0]?.status).toBe("active");
      expect(subscriptions.nextCursor).toBeTruthy();
      expect(
        (
          await call(
            `${path}/subscriptions?cursor=${subscriptions.nextCursor}`,
            200,
            deviceSubscriptionPageSchema,
          )
        ).body.items[0]?.status,
      ).toBe("expired");
      const lookup = json("POST", { mobile: "9999010440" });
      expect(
        (
          await call(
            `${path}/dispatch-recipients/lookup`,
            200,
            deviceDispatchRecipientSchema,
            lookup,
          )
        ).body.id,
      ).toBe(recipientId);
      expect(
        await problemCode(`/v1/agents/${other}/devices/dispatch-recipients/lookup`, 404, lookup),
      ).toBe("DEVICE_DISPATCH_RECIPIENT_NOT_FOUND");
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId, balance: 1_000_000 }),
      );
      const booked = (
        await call(
          "/v1/devices/bookings",
          201,
          deviceBookingDetailSchema,
          post({
            agentId,
            clientRef: randomUUID(),
            modelId: "rd-scan",
            quantity: 1,
            address,
            total: 194_700,
            deadline: new Date(Date.now() + 60_000).toISOString(),
          }),
        )
      ).body;
      const payload = {
        clientRef: randomUUID(),
        bookingId: booked.id,
        recipientId,
        quantity: 1,
        shippingDetails: "Fixture office",
      };
      const pair = await Promise.all([
        raw(`${path}/dispatches`, post(payload)),
        raw(`${path}/dispatches`, post({ ...payload, clientRef: randomUUID() })),
      ]);
      expect(pair.map((res) => res.status).sort()).toEqual([201, 409]);
      const succeeded = deviceDispatchSchema.parse(
        await pair.find((res) => res.status === 201)!.json(),
      );
      expect(
        (
          await call(
            `${path}/dispatches`,
            200,
            deviceDispatchSchema,
            post({ ...payload, clientRef: succeeded.id }),
          )
        ).body,
      ).toEqual(succeeded);
      expect(
        await problemCode(
          `${path}/dispatches`,
          409,
          post({ ...payload, clientRef: succeeded.id, quantity: 2 }),
        ),
      ).toBe("IDEMPOTENCY_CONFLICT");
      expect(await problemCode(`/v1/agents/${other}/devices/dispatches/${succeeded.id}`, 404)).toBe(
        "DEVICE_DISPATCH_NOT_FOUND",
      );
      expect(
        (await call(`${path}/dispatches/${succeeded.id}`, 200, deviceDispatchSchema)).body,
      ).toEqual(succeeded);
      expect(
        (await call(`${path}/dispatches`, 200, deviceDispatchPageSchema)).body.items,
      ).toHaveLength(1);
      expect(
        (await call(`${path}/bookings`, 200, deviceBookingPageSchema)).body.items[0]
          ?.remainingQuantity,
      ).toBe(0);
    });

    it("tracks dispatch/delivery, insufficient balance, reversal refunds and 503 unavailability", async () => {
      const agent = randomUUID();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: agent, balance: 1_000_000 }),
      );
      const book = (over: Record<string, unknown> = {}, agentId = agent) => ({
        agentId,
        clientRef: randomUUID(),
        modelId: "rd-scan",
        quantity: 1,
        address,
        total: 194_700,
        deadline: new Date(Date.now() + 60_000).toISOString(),
        ...over,
      });

      const booked = (
        await call("/v1/devices/bookings", 201, deviceBookingDetailSchema, post(book()))
      ).body;
      expect(booked.status).toBe("booked");
      await control(simulatorControlPaths.deviceDispatch, {
        agentId: agent,
        id: booked.id,
        status: "dispatched",
      });
      await control(simulatorControlPaths.deviceDispatch, {
        agentId: agent,
        id: booked.id,
        status: "delivered",
      });
      const delivered = (
        await call(
          `/v1/agents/${agent}/devices/bookings/${booked.id}`,
          200,
          deviceBookingDetailSchema,
        )
      ).body;
      expect(delivered.events.map(({ status }) => status)).toEqual([
        "booked",
        "dispatched",
        "delivered",
      ]);

      const poor = randomUUID();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: poor, balance: 100 }),
      );
      const failed = (
        await call("/v1/devices/bookings", 201, deviceBookingDetailSchema, post(book({}, poor)))
      ).body;
      expect(failed).toMatchObject({
        status: "failed",
        payment: { state: "failed", reason: { code: "INSUFFICIENT_BALANCE" } },
      });

      const scenario = await raw(
        simulatorControlPaths.scenarios,
        json("POST", {
          service: "devices",
          agentId: agent,
          scenario: "unavailable",
          remaining: 1,
        }),
      );
      expect(scenario.status).toBe(201);
      const unavailable = await call("/v1/devices/bookings", 503, coreProblemSchema, post(book()));
      expect(unavailable.body.code).toBe("SERVICE_UNAVAILABLE");
      expect(unavailable.response.headers.get("retry-after")).toBe("5");
    });
  });
});
