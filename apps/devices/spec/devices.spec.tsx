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
const catalogue = {
  items: [
    rd,
    { ...rd, id: "rd-desk", name: "RD Desktop Scanner", subscription: null, available: false },
  ],
};
const address = {
  recipient: "Fictional Agent",
  line1: "12 Sample Street",
  city: "Pune",
  state: "Maharashtra",
  postalCode: "411001",
};
const booked = {
  id: "00000000-0000-4000-8000-0000000000b1",
  model: rd,
  quantity: 1,
  total: 194_700,
  status: "booked",
  createdAt: "2026-11-21T09:00:00.000Z",
  courier: null,
  trackingNumber: null,
  dispatchedAt: null,
  deliveredAt: null,
  payment: { id: "p", state: "success", reason: null },
};
const delivered = {
  ...booked,
  id: "00000000-0000-4000-8000-0000000000b2",
  status: "delivered",
  courier: "Simulator Courier",
  trackingNumber: "SIM-1234",
  dispatchedAt: "2026-11-21T09:05:00.000Z",
  deliveredAt: "2026-11-21T09:10:00.000Z",
};
const detail = {
  ...delivered,
  address,
  events: [
    { status: "booked", at: "2026-11-21T09:00:00.000Z" },
    { status: "dispatched", at: "2026-11-21T09:05:00.000Z" },
    { status: "delivered", at: "2026-11-21T09:10:00.000Z" },
  ],
};

const Screen = () => (
  <ToastProvider>
    <DevicesPage />
  </ToastProvider>
);
const base = [
  http.get(`${apiUrl}/portal/devices/v1/catalogue`, () => HttpResponse.json(catalogue)),
  http.get(`${apiUrl}/portal/devices/v1/bookings`, () =>
    HttpResponse.json({ items: [delivered, booked], nextCursor: null }),
  ),
  http.get(`${apiUrl}/portal/devices/v1/bookings/${delivered.id}`, () => HttpResponse.json(detail)),
];

async function openBooking() {
  fireEvent.click(await screen.findByRole("button", { name: "Book RD Fingerprint Scanner" }));
  return screen.findByRole("dialog", { name: "Book RD Fingerprint Scanner" });
}
function fillAddress(dialog: HTMLElement) {
  const form = within(dialog);
  for (const [label, value] of [
    ["Address line 1", address.line1],
    ["City", address.city],
    ["State", address.state],
    ["PIN code", address.postalCode],
  ] as const)
    fireEvent.change(form.getByLabelText(label), { target: { value } });
}
async function enterTpin(value = "135790") {
  const dialog = within(await screen.findByRole("dialog", { name: "Confirm booking with TPIN" }));
  fireEvent.change(dialog.getByLabelText("TPIN", { exact: true }), { target: { value } });
  fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
}

it("lists devices with pricing and orders with status and tracking", async () => {
  await open(Screen, { requireActive: true, handlers: base });
  expect(await screen.findByRole("heading", { name: "Device booking" })).toBeVisible();
  expect(await screen.findByText("RD Fingerprint Scanner")).toBeVisible();
  expect(screen.getAllByText("₹1,947.00").length).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: "Book RD Desktop Scanner" })).toBeDisabled();
  const table = await screen.findByRole("table", { name: "Device bookings" });
  expect(within(table).getByText("Delivered")).toBeVisible();
  expect(within(table).getByText("Booked")).toBeVisible();
  expect(within(table).getByText("Simulator Courier · SIM-1234")).toBeVisible();
  fireEvent.click(within(table).getByRole("button", { name: `Track booking ${delivered.id}` }));
  const drawer = await screen.findByRole("dialog", { name: "Booking details" });
  const history = await within(drawer).findByRole("list", { name: "Booking history" });
  expect(
    within(history)
      .getAllByRole("listitem")
      .map((item) => item.textContent?.split(" ·")[0]),
  ).toEqual(["Booked", "Dispatched", "Delivered"]);
  expect(within(drawer).getByText("SIM-1234")).toBeVisible();
});

it("shows an empty state, and retries after a list error", async () => {
  let calls = 0;
  await open(Screen, {
    requireActive: true,
    handlers: [
      ...base.slice(0, 1),
      http.get(`${apiUrl}/portal/devices/v1/bookings`, () =>
        calls++ === 0
          ? HttpResponse.json({}, { status: 500 })
          : HttpResponse.json({ items: [], nextCursor: null }),
      ),
    ],
  });
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No device bookings yet")).toBeVisible();
});

it("validates the address, then books with the TPIN and one idempotency key", async () => {
  const requests: Array<{ key: string | null; body: Record<string, unknown> }> = [];
  await open(Screen, {
    requireActive: true,
    handlers: [
      ...base,
      http.post(`${apiUrl}/portal/devices/v1/bookings`, async ({ request }) => {
        requests.push({
          key: request.headers.get("Idempotency-Key"),
          body: (await request.json()) as Record<string, unknown>,
        });
        return HttpResponse.json({ ...detail, ...booked, address, events: [] }, { status: 201 });
      }),
    ],
  });
  const dialog = await openBooking();
  expect(within(dialog).getByLabelText("Recipient name")).toHaveValue("Fictional Agent");
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue to TPIN" }));
  expect(within(dialog).getAllByText("Required").length).toBeGreaterThan(0);
  fillAddress(dialog);
  fireEvent.change(within(dialog).getByLabelText("PIN code"), { target: { value: "12" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue to TPIN" }));
  expect(within(dialog).getByText("Enter a 6-digit PIN code")).toBeVisible();
  fireEvent.change(within(dialog).getByLabelText("PIN code"), { target: { value: "411001" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  expect((await screen.findAllByText("Booked 1 × RD Fingerprint Scanner")).length).toBeGreaterThan(
    0,
  );
  expect(requests).toHaveLength(1);
  expect(requests[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(requests[0]!.body).toEqual({
    modelId: "rd-scan",
    quantity: 1,
    total: 194_700,
    address,
    tpin: "135790",
  });
});

it("keeps the key on a wrong TPIN and reports a changed price", async () => {
  const keys: Array<string | null> = [];
  const answers = [
    HttpResponse.json(
      { code: "TPIN_INVALID", status: 422, title: "Invalid", attemptsLeft: 2 },
      { status: 422 },
    ),
    HttpResponse.json(
      {
        code: "DEVICE_PRICE_CHANGED",
        status: 409,
        title: "Conflict",
        detail: "The price changed.",
      },
      { status: 409 },
    ),
  ];
  await open(Screen, {
    requireActive: true,
    handlers: [
      ...base,
      http.post(`${apiUrl}/portal/devices/v1/bookings`, ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        return answers.shift()!;
      }),
    ],
  });
  const dialog = await openBooking();
  fillAddress(dialog);
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin("000000");
  expect(await screen.findByText(/Incorrect TPIN/)).toBeVisible();
  await enterTpin();
  expect(await screen.findByText("The price changed.")).toBeVisible();
  await waitFor(() => expect(keys).toHaveLength(2));
  expect(keys[0]).toBe(keys[1]);
});

it("uses PaginationBar and shortens long simulator tracking IDs on Devices", async () => {
  const longTracking = "SIM-2b729ab3-4c12-4e8a-9f01-1234567890ab";
  await open(Screen, {
    url: "/devices",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/devices/v1/catalogue`, () => HttpResponse.json({ items: [] })),
      http.get(`${apiUrl}/portal/devices/v1/bookings`, () =>
        HttpResponse.json({
          items: [
            {
              id: "00000000-0000-4000-8000-0000000000b2",
              model: {
                id: "rd-scan",
                name: "RD Fingerprint Scanner",
                kind: "rd",
                price: 150_000,
                deposit: 0,
                subscription: null,
                gst: 27_000,
                total: 177_000,
                available: true,
              },
              quantity: 1,
              total: 177_000,
              status: "dispatched",
              createdAt: "2026-11-21T09:00:00.000Z",
              courier: "Simulator Courier",
              trackingNumber: longTracking,
              dispatchedAt: "2026-11-21T09:05:00.000Z",
              deliveredAt: null,
              payment: { id: "p", state: "success", reason: null },
            },
          ],
          nextCursor: null,
        }),
      ),
    ],
  });
  expect(await screen.findByText(/SIM-2b729ab3…/)).toBeVisible();
  expect(screen.queryByText(longTracking)).toBeNull();
  const nav = screen.getByRole("navigation", { name: "Device bookings pagination" });
  expect(within(nav).getByRole("button", { name: "Previous page" })).toBeDisabled();
  expect(within(nav).getByRole("button", { name: "Next page" })).toBeDisabled();
});

it("shows all required booking field errors at once, focuses first field, and maps server fieldErrors", async () => {
  await open(Screen, {
    url: "/devices",
    requireActive: true,
    handlers: [
      ...base,
      http.post(`${apiUrl}/portal/devices/v1/bookings`, () =>
        HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            fieldErrors: { "address.postalCode": "PIN code not serviceable" },
          },
          { status: 422 },
        ),
      ),
    ],
  });
  const dialog = await openBooking();
  fireEvent.change(within(dialog).getByLabelText("Recipient name"), { target: { value: "" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue to TPIN" }));

  expect(within(dialog).getAllByText("Required")).toHaveLength(4);
  expect(within(dialog).getByText("Enter a 6-digit PIN code")).toBeVisible();
  expect(document.activeElement).toBe(within(dialog).getByLabelText("Recipient name"));

  fireEvent.change(within(dialog).getByLabelText("Recipient name"), {
    target: { value: address.recipient },
  });
  fillAddress(dialog);
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();

  expect(
    await within(dialog).findByTestId("device-booking-field-postal-code-error"),
  ).toHaveTextContent("PIN code not serviceable");
  expect(document.activeElement).toBe(within(dialog).getByLabelText("PIN code"));
});
