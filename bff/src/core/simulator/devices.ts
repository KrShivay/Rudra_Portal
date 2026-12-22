import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  deviceBookingDetailSchema,
  deviceBookingSummarySchema,
  type CreateDeviceBooking,
  type DeviceBookingDetail,
  type DeviceBookingQuery,
  type DeviceModel,
} from "../contract/devices.js";
import { encodeCursor } from "./helpers.js";

const items: DeviceModel[] = [
  {
    id: "rd-scan",
    kind: "rd",
    name: "RD Fingerprint Scanner",
    price: 150_000,
    deposit: 0,
    gst: 29_700,
    total: 194_700,
    subscription: { name: "RD service", durationMonths: 12, price: 15_000 },
    available: true,
  },
  {
    id: "matm-pocket",
    kind: "matm",
    name: "Pocket mATM",
    price: 200_000,
    deposit: 50_000,
    gst: 39_600,
    total: 309_600,
    subscription: { name: "mATM service", durationMonths: 12, price: 20_000 },
    available: true,
  },
  {
    id: "rd-desk",
    kind: "rd",
    name: "RD Desktop Scanner",
    price: 250_000,
    deposit: 0,
    gst: 45_000,
    total: 295_000,
    subscription: null,
    available: false,
  },
];

type Tx = postgres.TransactionSql;
type Row = postgres.Row;
const minutes = 60_000;
export const simulatorDeviceCatalogue = { items };

export function prepareDeviceBooking({ modelId, quantity, total }: CreateDeviceBooking) {
  const model = items.find(({ id }) => id === modelId);
  if (!model)
    throw new ApplicationError(404, "DEVICE_NOT_FOUND", "Device model not found", {
      reason: "SIM_DEVICE_BOOKING_MODEL_UNKNOWN",
    });
  if (!model.available)
    throw new ApplicationError(409, "DEVICE_UNAVAILABLE", "Device unavailable", {
      reason: "SIM_DEVICE_BOOKING_MODEL_NOT_ORDERABLE",
    });
  if (model.total * quantity !== total)
    throw new ApplicationError(409, "DEVICE_PRICE_CHANGED", "Device price changed", {
      reason: "SIM_DEVICE_BOOKING_TOTAL_MISMATCH",
    });
  return model;
}

export async function recordDeviceBooking(
  tx: Tx,
  id: string,
  model: DeviceModel,
  input: CreateDeviceBooking,
) {
  await tx`insert into device_bookings (transaction_id, details)
    values (${id},${tx.json({ model, quantity: input.quantity, address: input.address })})`;
}

type Event = DeviceBookingDetail["events"][number];
function deviceDispatch(row: Row, now: Date) {
  const events: Event[] = [];
  const add = (status: Event["status"], date: Date) => {
    events.push({ status, at: date.toISOString() });
  };
  let dispatchedAt: string | null = null;
  let deliveredAt: string | null = null;

  if (row.state === "pending" || row.created_at.getTime() < row.completed_at.getTime()) {
    add("pending", row.created_at);
  }
  if (row.state === "failed") add("failed", row.completed_at);
  if (row.state === "success" || row.state === "reversed") {
    const booked: Date = row.completed_at;
    add("booked", booked);
    if (row.scenario === "reversal") {
      const refund: Date = row.reversed_at ?? row.reverse_at;
      const cancelled = new Date(booked.getTime() + (refund.getTime() - booked.getTime()) / 2);
      if (cancelled <= now) add("cancelled", cancelled);
      if (row.state === "reversed") add("refunded", refund);
    } else {
      const dispatched: Date = row.dispatched_at ?? new Date(booked.getTime() + 5 * minutes);
      const delivered: Date = row.delivered_at ?? new Date(dispatched.getTime() + 5 * minutes);
      if (dispatched <= now) {
        add("dispatched", dispatched);
        dispatchedAt = dispatched.toISOString();
      }
      if (delivered <= now) {
        add("delivered", delivered);
        deliveredAt = delivered.toISOString();
      }
    }
  }
  return {
    status: events.at(-1)!.status,
    events,
    dispatchedAt,
    deliveredAt,
    courier: dispatchedAt ? "Simulator Courier" : null,
    trackingNumber: dispatchedAt ? `SIM-${row.id}` : null,
  };
}

function bookingView(row: Row, now: Date) {
  return {
    id: row.id,
    ...row.details,
    ...deviceDispatch(row, now),
    total: Number(row.amount),
    remainingQuantity: row.remaining_quantity,
    createdAt: row.created_at.toISOString(),
    payment: {
      id: row.id,
      state: row.state,
      reason: row.reason_code ? { code: row.reason_code, message: row.reason_message } : null,
    },
  };
}

const columns = "t.*, b.details, b.dispatched_at, b.delivered_at";
export async function getDeviceBooking(sql: postgres.Sql, agentId: string, id: string) {
  const [row] = await sql`select ${sql.unsafe(columns)} from device_bookings b
    join transactions t on t.id=b.transaction_id where t.agent_id=${agentId} and t.id=${id}`;
  if (!row)
    throw new ApplicationError(404, "DEVICE_BOOKING_NOT_FOUND", "Booking not found", {
      reason: "SIM_DEVICE_BOOKING_TRANSACTION_UNKNOWN",
    });
  return deviceBookingDetailSchema.parse(bookingView(row, new Date()));
}

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);
export async function listDeviceBookings(
  sql: postgres.Sql,
  agentId: string,
  query: DeviceBookingQuery,
) {
  const { cursor, limit } = query;
  let after: z.infer<typeof cursorSchema> | undefined;
  if (cursor) {
    try {
      after = cursorSchema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    } catch {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid booking cursor", {
        reason: "SIM_DEVICE_BOOKING_CURSOR_DECODE_FAILED",
      });
    }
  }
  const rows = await sql`select ${sql.unsafe(columns)},
    case when t.state='success' and t.scenario <> 'reversal'
      then (b.details->>'quantity')::integer - coalesce((
        select sum(d.quantity)::integer from device_dispatches d where d.booking_id=t.id
      ), 0) else 0 end as remaining_quantity
    from device_bookings b
    join transactions t on t.id=b.transaction_id where t.agent_id=${agentId} and t.service='devices'
    ${after ? sql`and (t.created_at,t.id) < (${after[0]}::timestamptz,${after[1]})` : sql``}
    order by t.created_at desc,t.id desc limit ${limit + 1}`;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const now = new Date();
  return {
    items: page.map((row) => deviceBookingSummarySchema.parse(bookingView(row, now))),
    nextCursor:
      last && rows.length > limit ? encodeCursor(last.created_at.toISOString(), last.id) : null,
  };
}

export async function advanceDeviceDispatch(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  status: "dispatched" | "delivered",
) {
  // Timestamps come from the app clock, like the rest of the simulator, so a skewed DB clock
  // cannot place an event in the future.
  const now = new Date();
  const rows = await sql`update device_bookings b set
    dispatched_at=coalesce(b.dispatched_at,least(${now}::timestamptz,t.completed_at + interval '5 minutes')),
    delivered_at=case when ${status}='delivered'
      then coalesce(b.delivered_at, least(${now}::timestamptz, coalesce(b.dispatched_at, t.completed_at + interval '5 minutes') + interval '5 minutes'))
      else b.delivered_at end
    from transactions t where t.id=b.transaction_id and t.id=${id}
    and t.agent_id=${agentId} and t.state='success' and t.scenario <> 'reversal'
    returning b.transaction_id`;
  if (!rows.length)
    throw new ApplicationError(404, "DEVICE_BOOKING_NOT_FOUND", "Shippable booking not found", {
      reason: "SIM_DEVICE_BOOKING_NOT_SHIPPABLE",
    });
}
