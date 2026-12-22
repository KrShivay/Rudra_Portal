import { requestGeoJson } from "../../platform/request-geo.js";
import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  deviceDispatchSchema,
  deviceDispatchSummarySchema,
  deviceSubscriptionStatusSchema,
  type CreateDeviceDispatch,
} from "../contract/device-dispatch.js";
import type { DeviceBookingQuery } from "../contract/devices.js";
import { encodeCursor } from "./helpers.js";

type Sql = postgres.Sql | postgres.TransactionSql;

async function requireDistributor(sql: Sql, agentId: string) {
  const [manager] = await sql`select 1 from subagent_managers where agent_id=${agentId}`;
  if (!manager)
    throw new ApplicationError(403, "DEVICE_DISPATCH_FORBIDDEN", "Distributor required", {
      reason: "SIM_DEVICE_DISPATCH_MANAGER_REQUIRED",
    });
}

async function findRecipient(sql: Sql, agentId: string, pick: { mobile: string } | { id: string }) {
  const by = "mobile" in pick ? sql`mobile=${pick.mobile}` : sql`id=${pick.id}`;
  const [recipient] = await sql<{ id: string; name: string }[]>`
    select id, concat_ws(' ', first_name, last_name) as name from sub_agents
    where manager_agent_id=${agentId} and status='active' and ${by} for share`;
  if (!recipient)
    throw new ApplicationError(404, "DEVICE_DISPATCH_RECIPIENT_NOT_FOUND", "Sub-agent not found", {
      reason: "SIM_DEVICE_DISPATCH_ACTIVE_RECIPIENT_MISSING",
    });
  return recipient;
}

export async function lookupDispatchRecipient(sql: postgres.Sql, agentId: string, mobile: string) {
  await requireDistributor(sql, agentId);
  return findRecipient(sql, agentId, { mobile });
}

function pageAfter(cursor: string | undefined, time: z.ZodType<string>) {
  if (!cursor) return;
  try {
    return z.tuple([time, z.uuid()]).parse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid device cursor", {
      reason: "SIM_DEVICE_STATUS_CURSOR_INVALID",
    });
  }
}

export async function listDeviceSubscriptions(
  sql: postgres.Sql,
  agentId: string,
  query: DeviceBookingQuery,
) {
  const after = pageAfter(query.cursor, z.iso.date());
  const rows = await sql`select id, starts_on::text, details from device_subscriptions
    where agent_id=${agentId}
    ${after ? sql`and (starts_on,id) < (${after[0]}::date,${after[1]})` : sql``}
    order by starts_on desc,id desc limit ${query.limit + 1}`;
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map((row) =>
      deviceSubscriptionStatusSchema.parse({
        ...row.details,
        id: row.id,
        startsOn: row.starts_on,
      }),
    ),
    nextCursor: last && rows.length > query.limit ? encodeCursor(last.starts_on, last.id) : null,
  };
}

export async function seedDeviceSubscriptions(sql: postgres.Sql, agentId: string) {
  const fixtures = [
    {
      id: "10000000-0000-4000-8000-000000000001",
      device: "Pocket mATM",
      serial: "SIM-MATM-01",
      plan: "mATM service",
      startsOn: "2026-01-01",
      endsOn: "2026-12-31",
      renewsOn: "2027-01-01",
      status: "active",
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      device: "RD Fingerprint Scanner",
      serial: null,
      plan: "RD service",
      startsOn: "2025-01-01",
      endsOn: "2025-12-31",
      renewsOn: null,
      status: "expired",
    },
  ];
  for (const { id, startsOn, ...details } of fixtures) {
    await sql`insert into device_subscriptions (agent_id,id,starts_on,details)
      values (${agentId},${id},${startsOn},${sql.json(details)})
      on conflict (agent_id,id) do update set details=excluded.details, starts_on=excluded.starts_on`;
  }
}

export async function dispatchDevices(
  sql: postgres.Sql,
  agentId: string,
  input: CreateDeviceDispatch,
  key: unknown,
) {
  const { clientRef: id, ...request } = input;
  if (key !== id)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Idempotency key must match clientRef", {
      reason: "SIM_DEVICE_DISPATCH_KEY_MISMATCH",
    });
  return sql.begin(async (tx) => {
    await requireDistributor(tx, agentId);
    await tx`select pg_advisory_xact_lock(hashtextextended(${`device-dispatch:${agentId.toLowerCase()}:${id.toLowerCase()}`},0))`;
    const [previous] =
      await tx`select details from device_dispatches where agent_id=${agentId} and id=${id}`;
    if (previous) {
      const dispatch = deviceDispatchSchema.parse(previous.details);
      if (
        dispatch.bookingId !== request.bookingId ||
        dispatch.recipientId !== request.recipientId ||
        dispatch.shippingDetails !== request.shippingDetails ||
        dispatch.quantity !== request.quantity
      )
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Dispatch details changed", {
          reason: "SIM_DEVICE_DISPATCH_REPLAY_MISMATCH",
        });
      return { dispatch, replayed: true };
    }
    // Lock the order before reading the allocation sum. Each submit sees earlier committed allocations.
    const [booking] =
      await tx`select b.details from device_bookings b join transactions t on t.id=b.transaction_id
      where t.id=${request.bookingId} and t.agent_id=${agentId}
      and t.state='success' and t.scenario <> 'reversal' for update of b`;
    if (!booking)
      throw new ApplicationError(
        404,
        "DEVICE_DISPATCH_ORDER_NOT_FOUND",
        "Purchased order not found",
        {
          reason: "SIM_DEVICE_DISPATCH_PURCHASE_MISSING",
        },
      );
    const recipient = await findRecipient(tx, agentId, { id: request.recipientId });
    const [stock] =
      await tx`select coalesce(sum(quantity),0)::integer as used from device_dispatches
      where booking_id=${request.bookingId}`;
    if (request.quantity > Number(booking.details.quantity) - Number(stock!.used))
      throw new ApplicationError(
        409,
        "DEVICE_DISPATCH_QUANTITY_UNAVAILABLE",
        "Quantity exceeds remaining stock",
        {
          reason: "SIM_DEVICE_DISPATCH_STOCK_EXCEEDED",
        },
      );
    const dispatch = deviceDispatchSchema.parse({
      ...request,
      id,
      recipientName: recipient.name,
      status: "recorded",
      device: booking.details.model.name,
      createdAt: new Date().toISOString(),
    });
    await tx`insert into device_dispatches (geo,agent_id,id,booking_id,quantity,created_at,details)
      values (${requestGeoJson(tx)},${agentId},${id},${request.bookingId},${request.quantity},${dispatch.createdAt},${tx.json(dispatch)})`;
    return { dispatch, replayed: false };
  });
}

export async function listDeviceDispatches(
  sql: postgres.Sql,
  agentId: string,
  query: DeviceBookingQuery,
) {
  await requireDistributor(sql, agentId);
  const after = pageAfter(query.cursor, z.iso.datetime());
  const rows = await sql`select d.id,d.created_at,d.details from device_dispatches d
    join device_bookings b on b.transaction_id=d.booking_id
    where d.agent_id=${agentId}
    ${after ? sql`and (d.created_at,d.id) < (${after[0]}::timestamptz,${after[1]})` : sql``}
    order by d.created_at desc,d.id desc limit ${query.limit + 1}`;
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    // Stored details include shipping details, which the list omits.
    items: page.map((row) => deviceDispatchSummarySchema.strip().parse(row.details)),
    nextCursor:
      last && rows.length > query.limit
        ? encodeCursor(last.created_at.toISOString(), last.id)
        : null,
  };
}

export async function getDeviceDispatch(sql: postgres.Sql, agentId: string, id: string) {
  await requireDistributor(sql, agentId);
  const [row] = await sql`select d.details from device_dispatches d
    join device_bookings b on b.transaction_id=d.booking_id where d.agent_id=${agentId} and d.id=${id}`;
  if (!row)
    throw new ApplicationError(404, "DEVICE_DISPATCH_NOT_FOUND", "Dispatch not found", {
      reason: "SIM_DEVICE_DISPATCH_RECEIPT_MISSING",
    });
  return deviceDispatchSchema.parse(row.details);
}
