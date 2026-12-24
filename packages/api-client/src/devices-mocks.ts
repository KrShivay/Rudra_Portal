import { HttpResponse, http } from "msw";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  CreateDeviceBookingApiArg,
  GetDeviceBookingApiResponse,
  ListDeviceBookingsApiResponse,
  ListDeviceCatalogueApiResponse,
} from "./generated-api";

const address = {
  recipient: "Fictional Agent",
  line1: "12 Sample Street",
  city: "Pune",
  state: "Maharashtra",
  postalCode: "411001",
};

const catalogue: ListDeviceCatalogueApiResponse["items"] = [
  {
    id: "rd-scan",
    name: "RD Fingerprint Scanner",
    kind: "rd",
    price: 150_000,
    deposit: 0,
    subscription: { name: "RD service", durationMonths: 12, price: 15_000 },
    gst: 29_700,
    total: 194_700,
    available: true,
  },
  {
    id: "rd-desk",
    name: "RD Desktop Scanner",
    kind: "rd",
    price: 120_000,
    deposit: 0,
    subscription: null,
    gst: 21_600,
    total: 141_600,
    available: false,
  },
  {
    id: "matm-mobile",
    name: "mATM Mobile Kit",
    kind: "matm",
    price: 250_000,
    deposit: 50_000,
    subscription: { name: "mATM service", durationMonths: 12, price: 20_000 },
    gst: 48_600,
    total: 368_600,
    available: true,
  },
];

const bookings: GetDeviceBookingApiResponse[] = [
  {
    id: "5f0c2d7e-4a51-4c1e-9d8b-2a6f1e0b7a01",
    model: catalogue[0]!,
    quantity: 1,
    total: 194_700,
    status: "delivered",
    createdAt: "2026-11-10T06:15:00Z",
    courier: "Delhivery",
    trackingNumber: "DL100245781",
    dispatchedAt: "2026-11-12T09:00:00Z",
    deliveredAt: "2026-11-14T11:30:00Z",
    payment: { id: "pay-device-1001", state: "success", reason: null },
    address,
    events: [
      { status: "pending", at: "2026-11-10T06:15:00Z" },
      { status: "booked", at: "2026-11-10T06:16:00Z" },
      { status: "dispatched", at: "2026-11-12T09:00:00Z" },
      { status: "delivered", at: "2026-11-14T11:30:00Z" },
    ],
  },
  {
    id: "5f0c2d7e-4a51-4c1e-9d8b-2a6f1e0b7a02",
    model: catalogue[2]!,
    quantity: 1,
    total: 368_600,
    status: "dispatched",
    createdAt: "2026-11-18T08:40:00Z",
    courier: "Delhivery",
    trackingNumber: "DL100250912",
    dispatchedAt: "2026-11-20T07:10:00Z",
    deliveredAt: null,
    payment: { id: "pay-device-1002", state: "success", reason: null },
    address,
    events: [
      { status: "pending", at: "2026-11-18T08:40:00Z" },
      { status: "booked", at: "2026-11-18T08:41:00Z" },
      { status: "dispatched", at: "2026-11-20T07:10:00Z" },
    ],
  },
  {
    id: "5f0c2d7e-4a51-4c1e-9d8b-2a6f1e0b7a03",
    model: catalogue[0]!,
    quantity: 2,
    total: 389_400,
    status: "pending",
    createdAt: "2026-11-21T05:10:00Z",
    courier: null,
    trackingNumber: null,
    dispatchedAt: null,
    deliveredAt: null,
    payment: { id: "pay-device-1003", state: "pending", reason: null },
    address,
    events: [{ status: "pending", at: "2026-11-21T05:10:00Z" }],
  },
  {
    id: "5f0c2d7e-4a51-4c1e-9d8b-2a6f1e0b7a04",
    model: catalogue[2]!,
    quantity: 1,
    total: 368_600,
    status: "refunded",
    createdAt: "2026-11-05T10:20:00Z",
    courier: null,
    trackingNumber: null,
    dispatchedAt: null,
    deliveredAt: null,
    payment: {
      id: "pay-device-1004",
      state: "reversed",
      reason: { code: "PARTNER_REVERSED", message: "Payment reversed by the partner" },
    },
    address,
    events: [
      { status: "pending", at: "2026-11-05T10:20:00Z" },
      { status: "failed", at: "2026-11-05T10:22:00Z" },
      { status: "refunded", at: "2026-11-06T12:00:00Z" },
    ],
  },
];

export function deviceHandlers(
  url: (path: string) => string,
  authorize: () => Response | null,
  verifyTpin: (value?: string) => Response | null,
  problem: (status: number, error: string) => Response,
) {
  const summary = ({
    address: _address,
    events: _events,
    ...booking
  }: GetDeviceBookingApiResponse): ListDeviceBookingsApiResponse["items"][number] => booking;
  return [
    http.get(
      url("/portal/devices/v1/catalogue"),
      () => authorize() ?? HttpResponse.json({ items: catalogue }),
    ),
    http.get(
      url("/portal/devices/v1/bookings"),
      () => authorize() ?? HttpResponse.json({ items: bookings.map(summary), nextCursor: null }),
    ),
    http.get(url("/portal/devices/v1/bookings/:id"), ({ params }) => {
      const denied = authorize();
      if (denied) return denied;
      const booking = bookings.find(({ id }) => id === params.id);
      return booking
        ? HttpResponse.json({
            ...booking,
            message: booking.message ?? mockOutcomeMessage("device_booking", booking.status),
          })
        : problem(404, "DEVICE_BOOKING_NOT_FOUND");
    }),
    http.post(url("/portal/devices/v1/bookings"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const {
        modelId,
        quantity,
        total,
        address: shipTo,
        tpin,
      } = (await request.json()) as CreateDeviceBookingApiArg["body"];
      const rejected = verifyTpin(tpin);
      if (rejected) return rejected;
      const model = catalogue.find(({ id }) => id === modelId);
      if (!model) return problem(404, "DEVICE_NOT_FOUND");
      if (!model.available) return problem(409, "DEVICE_UNAVAILABLE");
      if (total !== model.total * quantity) return problem(409, "DEVICE_PRICE_CHANGED");
      const at = new Date().toISOString();
      const booking: GetDeviceBookingApiResponse = {
        id: crypto.randomUUID(),
        model,
        quantity,
        total,
        status: "booked",
        createdAt: at,
        courier: null,
        trackingNumber: null,
        dispatchedAt: null,
        deliveredAt: null,
        payment: { id: crypto.randomUUID(), state: "success", reason: null },
        address: shipTo,
        events: [
          { status: "pending", at },
          { status: "booked", at },
        ],
        message: mockOutcomeMessage("device_booking", "booked"),
      };
      bookings.unshift(booking);
      return HttpResponse.json(booking, { status: 201 });
    }),
  ];
}
