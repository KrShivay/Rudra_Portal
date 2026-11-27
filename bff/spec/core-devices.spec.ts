import { expect, it, vi } from "vitest";
import { createHttpCoreClient } from "../src/core/http-client.js";
import {
  createDeviceBookingSchema,
  deviceAddressSchema,
  deviceBookingDetailSchema,
} from "../src/core/contract/devices.js";
import { coreOperations } from "../src/core/contract/paths.js";
import { testConfig } from "./helpers.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const clientRef = "00000000-0000-4000-8000-000000000002";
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
  id: clientRef,
  model,
  quantity: 1,
  total: 177_000,
  status: "booked",
  createdAt: "2026-11-21T09:00:00.000Z",
  courier: null,
  trackingNumber: null,
  dispatchedAt: null,
  deliveredAt: null,
  payment: { id: clientRef, state: "success", reason: null },
  address,
  events: [{ status: "booked", at: "2026-11-21T09:00:00.000Z" }],
};

it("validates addresses, quantities and booking requests", () => {
  expect(deviceAddressSchema.safeParse(address).success).toBe(true);
  expect(deviceAddressSchema.safeParse({ ...address, postalCode: "01234" }).success).toBe(false);
  expect(deviceAddressSchema.safeParse({ ...address, extra: 1 }).success).toBe(false);
  const request = {
    agentId,
    clientRef,
    modelId: "rd-scan",
    quantity: 1,
    address,
    total: 177_000,
    deadline: "2026-11-21T09:05:00.000Z",
  };
  expect(createDeviceBookingSchema.safeParse(request).success).toBe(true);
  for (const change of [{ quantity: 0 }, { quantity: 11 }, { total: 0 }, { modelId: "a b" }])
    expect(createDeviceBookingSchema.safeParse({ ...request, ...change }).success).toBe(false);
  expect(coreOperations.createDeviceBooking.requiresIdempotencyKey).toBe(true);
});

it("uses the device paths, the idempotency key and reports replays", async () => {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockResolvedValueOnce(Response.json({ items: [model] }));
  fetcher.mockResolvedValueOnce(Response.json(booking, { status: 201 }));
  fetcher.mockResolvedValueOnce(Response.json(booking, { status: 200 }));
  fetcher.mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  fetcher.mockResolvedValueOnce(Response.json(booking));
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  const context = { requestId: "example-request" };
  const request = {
    agentId,
    clientRef,
    modelId: "rd-scan",
    quantity: 1,
    address,
    total: 177_000,
    deadline: "2026-11-21T09:05:00.000Z",
  };
  try {
    expect((await core.listDeviceCatalogue(context)).items).toHaveLength(1);
    expect((await core.createDeviceBooking(request, context)).replayed).toBe(false);
    expect((await core.createDeviceBooking(request, context)).replayed).toBe(true);
    await core.listDeviceBookings(agentId, { limit: 10 }, context);
    expect(
      deviceBookingDetailSchema.parse(await core.getDeviceBooking(agentId, clientRef, context)).id,
    ).toBe(clientRef);
    const calls = fetcher.mock.calls.map(([url, init]) => [
      new URL(String(url)).pathname + new URL(String(url)).search,
      init?.method,
      new Headers(init?.headers).get("Idempotency-Key"),
    ]);
    expect(calls).toEqual([
      ["/v1/devices/catalogue", "GET", null],
      ["/v1/devices/bookings", "POST", clientRef],
      ["/v1/devices/bookings", "POST", clientRef],
      [`/v1/agents/${agentId}/devices/bookings?limit=10`, "GET", null],
      [`/v1/agents/${agentId}/devices/bookings/${clientRef}`, "GET", null],
    ]);
  } finally {
    await core.close();
  }
});
