import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { ToastProvider } from "@rd/ui";
import { apiUrl, open } from "./harness";
import { Component as DevicesPage } from "../src/DevicesPage";

const rd = {
  id: "rd-scan",
  name: "RD Fingerprint Scanner",
  kind: "rd",
  price: 150_000,
  deposit: 0,
  subscription: { name: "RD service", durationMonths: 12, price: 15_000 },
  gst: 29_700,
  total: 194_700,
  available: true,
};

const bookingWithStock = {
  id: "00000000-0000-4000-8000-0000000000b3",
  model: rd,
  quantity: 3,
  remainingQuantity: 2,
  total: 584_100,
  status: "booked",
  createdAt: "2026-12-20T09:00:00.000Z",
  courier: null,
  trackingNumber: null,
  dispatchedAt: null,
  deliveredAt: null,
  payment: { id: "p3", state: "success", reason: null },
};

const baseHandlers = [
  http.get(`${apiUrl}/portal/devices/v1/catalogue`, () => HttpResponse.json({ items: [rd] })),
  http.get(`${apiUrl}/portal/devices/v1/bookings`, () =>
    HttpResponse.json({ items: [bookingWithStock], nextCursor: null }),
  ),
];

const distributorMe = http.get(`${apiUrl}/portal/auth/v1/me`, () =>
  HttpResponse.json({
    id: "00000000-0000-4000-8000-000000000001",
    code: "10000001",
    name: "Distributor Agent",
    mobile: "9876543210",
    role: "distributor",
    status: "active",
    required: [],
    entitlements: ["aeps"],
  }),
);

const Screen = () => (
  <ToastProvider>
    <DevicesPage />
  </ToastProvider>
);

it("shows Booking, Orders and Subscription tabs for non-distributors and hides Dispatch", async () => {
  await open(Screen, { requireActive: true, handlers: baseHandlers });
  expect(await screen.findByTestId("devices-booking-tab")).toBeVisible();
  expect(screen.getByTestId("devices-orders-tab")).toBeVisible();
  expect(screen.getByTestId("devices-subscription-tab")).toBeVisible();
  expect(screen.queryByTestId("devices-dispatch-tab")).toBeNull();

  fireEvent.click(screen.getByTestId("devices-orders-tab"));
  expect(await screen.findByRole("table", { name: "Device bookings" })).toBeVisible();
});

it("pages device subscriptions and shows empty state", async () => {
  await open(Screen, {
    requireActive: true,
    handlers: [
      ...baseHandlers,
      http.get(`${apiUrl}/portal/devices/v1/subscriptions`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        if (!cursor) {
          return HttpResponse.json({
            items: [
              {
                id: "sub-1",
                device: "RD Fingerprint Scanner",
                serial: "SN-1001",
                plan: "Annual RD",
                startsOn: "2026-01-01",
                endsOn: "2026-12-31",
                renewsOn: "2026-12-25",
                status: "active",
              },
            ],
            nextCursor: "page-2",
          });
        }
        return HttpResponse.json({
          items: [
            {
              id: "sub-2",
              device: "mATM Reader",
              serial: null,
              plan: "Annual mATM",
              startsOn: "2025-01-01",
              endsOn: "2025-12-31",
              renewsOn: null,
              status: "expired",
            },
          ],
          nextCursor: null,
        });
      }),
    ],
  });

  fireEvent.click(await screen.findByTestId("devices-subscription-tab"));
  expect(await screen.findByTestId("devices-subscription-row-sub-1")).toBeVisible();
  expect(screen.getByText("Active")).toBeVisible();

  fireEvent.click(screen.getByTestId("devices-subscription-next"));
  expect(await screen.findByTestId("devices-subscription-row-sub-2")).toBeVisible();
  expect(screen.getByText("Expired")).toBeVisible();

  fireEvent.click(screen.getByTestId("devices-subscription-previous"));
  expect(await screen.findByTestId("devices-subscription-row-sub-1")).toBeVisible();
});

it("shows empty subscription state when there are no subscriptions", async () => {
  await open(Screen, {
    requireActive: true,
    handlers: [
      ...baseHandlers,
      http.get(`${apiUrl}/portal/devices/v1/subscriptions`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
    ],
  });

  fireEvent.click(await screen.findByTestId("devices-subscription-tab"));
  expect(await screen.findByTestId("devices-subscription-empty")).toBeVisible();
});

it("validates dispatch fields, requires 6-digit TPIN, and handles pending recovery by key", async () => {
  let submitCount = 0;
  let capturedKey: string | null = null;
  const recordedReceipt = {
    id: "disp-1",
    bookingId: bookingWithStock.id,
    recipientId: "sub-agent-1",
    recipientName: "Asha Subagent",
    device: "RD Fingerprint Scanner",
    quantity: 1,
    status: "recorded",
    createdAt: "2026-12-22T07:00:00.000Z",
    shippingDetails: "12 MG Road, Pune",
    message: "Dispatched 1 device to Asha Subagent.",
  };

  await open(Screen, {
    requireActive: true,
    handlers: [
      distributorMe,
      ...baseHandlers,
      http.get(`${apiUrl}/portal/devices/v1/dispatches`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
      http.post(`${apiUrl}/portal/devices/v1/dispatch-recipients/lookup`, () =>
        HttpResponse.json({ id: "sub-agent-1", name: "Asha Subagent" }),
      ),
      http.post(`${apiUrl}/portal/devices/v1/dispatches`, ({ request }) => {
        submitCount += 1;
        capturedKey = request.headers.get("Idempotency-Key");
        return HttpResponse.json(
          {
            status: "pending",
            message: "Dispatch is pending confirmation.",
            requestId: "req-disp-1",
          },
          { status: 202 },
        );
      }),
      http.get(`${apiUrl}/portal/devices/v1/dispatches/by-key/:key`, () =>
        HttpResponse.json({ dispatch: recordedReceipt }),
      ),
    ],
  });

  fireEvent.click(await screen.findByTestId("devices-dispatch-tab"));
  await screen.findByTestId("devices-dispatch-form");

  // Step 1 validation before filling fields
  fireEvent.click(screen.getByTestId("devices-dispatch-form-next"));
  expect(await screen.findByText("Select an order with remaining stock.")).toBeVisible();
  expect(screen.getByText("Enter a valid 10-digit mobile number.")).toBeVisible();
  expect(screen.getByText("Enter shipping details in English.")).toBeVisible();
  expect(screen.getByText("Enter a quantity within the remaining stock.")).toBeVisible();

  // Select order via SearchSelect autocomplete once orders finish loading
  await waitFor(() => expect(screen.queryByTestId("devices-dispatch-orders-loading")).toBeNull());
  const orderInput = screen.getByTestId("devices-dispatch-order");
  if (!screen.queryByRole("option", { name: /RD Fingerprint Scanner/ })) {
    fireEvent.mouseDown(orderInput);
  }
  fireEvent.click(await screen.findByRole("option", { name: /RD Fingerprint Scanner/ }));

  fireEvent.change(screen.getByTestId("devices-dispatch-mobile-input"), {
    target: { value: "9876543211" },
  });
  fireEvent.change(screen.getByTestId("devices-dispatch-shipping-input"), {
    target: { value: "12 MG Road, Pune" },
  });
  fireEvent.change(screen.getByTestId("devices-dispatch-quantity-input"), {
    target: { value: "1" },
  });

  fireEvent.click(screen.getByTestId("devices-dispatch-form-next"));

  // Review step shows looked-up sub-agent name
  const review = await screen.findByTestId("devices-dispatch-review");
  expect(within(review).getByText("Asha Subagent")).toBeVisible();

  // TPIN validation
  fireEvent.click(screen.getByTestId("devices-dispatch-form-submit"));
  expect(await screen.findByText("Enter your six-digit TPIN.")).toBeVisible();
  expect(submitCount).toBe(0);

  // Submit with 6-digit TPIN -> 202 pending
  fireEvent.change(screen.getByTestId("devices-dispatch-tpin-input"), {
    target: { value: "135790" },
  });
  fireEvent.click(screen.getByTestId("devices-dispatch-form-submit"));

  const outcome = await screen.findByTestId("devices-dispatch-outcome");
  expect(within(outcome).getByText("Dispatch is pending confirmation.")).toBeVisible();
  await waitFor(() => expect(capturedKey).toMatch(/^[0-9a-f-]{36}$/));

  // Check status by idempotency key -> resolves to recorded receipt
  fireEvent.click(screen.getByTestId("devices-dispatch-check"));
  const receipt = await screen.findByTestId("devices-dispatch-receipt");
  expect(within(receipt).getByText("Dispatched 1 device to Asha Subagent.")).toBeVisible();
  expect(within(receipt).getByText("12 MG Road, Pune")).toBeVisible();
});

it("handles explicit recorded dispatch response directly", async () => {
  const recordedReceipt = {
    id: "disp-2",
    bookingId: bookingWithStock.id,
    recipientId: "sub-agent-1",
    recipientName: "Asha Subagent",
    device: "RD Fingerprint Scanner",
    quantity: 1,
    status: "recorded",
    createdAt: "2026-12-22T07:05:00.000Z",
    shippingDetails: "45 Station Road, Nashik",
    message: "Dispatch recorded.",
  };

  await open(Screen, {
    requireActive: true,
    handlers: [
      distributorMe,
      ...baseHandlers,
      http.get(`${apiUrl}/portal/devices/v1/dispatches`, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
      ),
      http.post(`${apiUrl}/portal/devices/v1/dispatch-recipients/lookup`, () =>
        HttpResponse.json({ id: "sub-agent-1", name: "Asha Subagent" }),
      ),
      http.post(`${apiUrl}/portal/devices/v1/dispatches`, () =>
        HttpResponse.json(recordedReceipt, { status: 201 }),
      ),
    ],
  });

  fireEvent.click(await screen.findByTestId("devices-dispatch-tab"));
  const orderInput = await screen.findByTestId("devices-dispatch-order");
  fireEvent.mouseDown(orderInput);
  fireEvent.click(await screen.findByRole("option", { name: /RD Fingerprint Scanner/ }));

  fireEvent.change(screen.getByTestId("devices-dispatch-mobile-input"), {
    target: { value: "9876543211" },
  });
  fireEvent.change(screen.getByTestId("devices-dispatch-shipping-input"), {
    target: { value: "45 Station Road, Nashik" },
  });
  fireEvent.change(screen.getByTestId("devices-dispatch-quantity-input"), {
    target: { value: "1" },
  });
  fireEvent.click(screen.getByTestId("devices-dispatch-form-next"));

  await screen.findByTestId("devices-dispatch-review");
  fireEvent.change(screen.getByTestId("devices-dispatch-tpin-input"), {
    target: { value: "135790" },
  });
  fireEvent.click(screen.getByTestId("devices-dispatch-form-submit"));

  const receipt = await screen.findByTestId("devices-dispatch-receipt");
  expect(within(receipt).getByText("Dispatch recorded.")).toBeVisible();
  expect(within(receipt).getByText("45 Station Road, Nashik")).toBeVisible();
});
