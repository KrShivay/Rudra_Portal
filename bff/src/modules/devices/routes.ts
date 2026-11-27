import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  deviceBookingDetailSchema,
  deviceBookingInputSchema,
  deviceBookingPageSchema,
  deviceBookingParamsSchema,
  deviceBookingQuerySchema,
  deviceCatalogueSchema,
} from "../../core/contract/devices.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, mapError, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import { sessionCookie } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const coreMessages = new Map([
  ["DEVICE_NOT_FOUND", "Device model not found"],
  ["DEVICE_UNAVAILABLE", "This device is not available right now"],
  ["DEVICE_PRICE_CHANGED", "The price changed. Refresh the catalogue and try again"],
  ["DEVICE_BOOKING_NOT_FOUND", "Booking not found"],
]);
const operation = "device.booking.created";
const rate = `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`;

export async function coreDeviceCall<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = coreMessages.get(error.code);
      if (message) throw new ApplicationError(error.status, error.code, message);
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected");
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable");
    throw error;
  }
}

export async function registerDeviceRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      "listDeviceCatalogue" | "createDeviceBooking" | "listDeviceBookings" | "getDeviceBooking"
    >;
    database: Database;
    redis: Redis;
    config: Config;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin">;
  },
) {
  const { core, redis, config } = deps;
  const idem = createIdempotencyStore(deps.database, redis, config.IDEMPOTENCY_LOCK_MS);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const access = new WeakMap<
    FastifyRequest,
    { agentId: string; session: Awaited<ReturnType<typeof deps.factors.current>>["session"] }
  >();
  const context = (r: FastifyRequest) => ({
    requestId: r.id,
    ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
  });
  // Devices are sold to AePS agents (RD and mATM hardware), so the AePS entitlement gates them.
  api.addHook("preValidation", async (request, reply) => {
    const write = request.method === "POST";
    const { session, profile } = await deps.factors.current(request.cookies[sessionCookie], true);
    if (!profile.entitlements.some(({ serviceCode, enabled }) => enabled && serviceCode === "aeps"))
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    if (write && profile.required.length) {
      const only = profile.required.every((item) => item === "tpin_setup");
      throw new ApplicationError(
        403,
        only ? "TPIN_SETUP_REQUIRED" : "SETUP_REQUIRED",
        "Account setup required",
        { required: profile.required },
      );
    }
    const key = write ? `rl:money:${session.agentId}` : `rl:devices:read:${session.agentId}`;
    const count = Number(await redis.eval(rate, 1, key, write ? config.MONEY_WINDOW_SECONDS : 60));
    if (count > (write ? config.MONEY_AGENT_LIMIT : 120)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
    if (write && profile.moneyBlockedUntil && profile.moneyBlockedUntil.getTime() > Date.now()) {
      reply.header(
        "Retry-After",
        String(Math.ceil((profile.moneyBlockedUntil.getTime() - Date.now()) / 1000)),
      );
      throw new ApplicationError(403, "MONEY_COOLDOWN", "Money transactions temporarily blocked");
    }
    access.set(request, { agentId: session.agentId, session });
  });

  api.get(
    "/catalogue",
    {
      schema: {
        operationId: "listDeviceCatalogue",
        response: { 200: deviceCatalogueSchema, ...errors },
      },
    },
    (r) => coreDeviceCall(() => core.listDeviceCatalogue(context(r))),
  );

  api.get(
    "/bookings",
    {
      schema: {
        operationId: "listDeviceBookings",
        querystring: deviceBookingQuerySchema,
        response: { 200: deviceBookingPageSchema, ...errors },
      },
    },
    (r) =>
      coreDeviceCall(() => core.listDeviceBookings(access.get(r)!.agentId, r.query, context(r))),
  );

  api.get(
    "/bookings/:id",
    {
      schema: {
        operationId: "getDeviceBooking",
        params: deviceBookingParamsSchema,
        response: { 200: deviceBookingDetailSchema, ...errors },
      },
    },
    (r) =>
      coreDeviceCall(() => core.getDeviceBooking(access.get(r)!.agentId, r.params.id, context(r))),
  );

  api.post(
    "/bookings",
    {
      bodyLimit: 8 * 1024,
      schema: {
        operationId: "createDeviceBooking",
        headers: z
          .object({ "idempotency-key": z.uuid(), traceparent: z.string().optional() })
          .passthrough(),
        // Optional so a missing TPIN maps to TPIN_REQUIRED, like createTransaction.
        body: deviceBookingInputSchema.extend({
          tpin: z
            .string()
            .regex(/^\d{6}$/)
            .optional(),
        }),
        response: { 200: deviceBookingDetailSchema, 201: deviceBookingDetailSchema, ...errors },
      },
    },
    async (r, reply) => {
      const { agentId, session } = access.get(r)!;
      const key = r.headers["idempotency-key"];
      const { tpin, ...input } = r.body;
      // Verified on every request, including idempotent retries; never hashed, stored or logged.
      await deps.factors.verifyTpin(session, tpin, { requestId: r.id, ip: r.ip }, key);
      const hash = requestHash(input);
      const token = await idem.acquire(agentId, key);
      if (!token) {
        reply.header("Retry-After", "1");
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress");
      }
      try {
        let clientRef: string;
        let replayed = false;
        const existing = await idem.find(agentId, key);
        if (existing) {
          if (
            existing.operation !== operation ||
            existing.requestHash !== hash ||
            !existing.resourceId
          )
            throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict");
          clientRef = existing.resourceId;
          replayed = true;
        } else {
          clientRef = randomUUID();
          const at = new Date();
          await deps.database.db.transaction(async (tx) => {
            await idem.insert(tx, {
              agentId,
              key,
              operation,
              requestHash: hash,
              resourceId: clientRef,
              responseStatus: 201,
              createdAt: at,
              expiresAt: new Date(at.getTime() + config.IDEMPOTENCY_TTL_SECONDS * 1000),
            });
            await tx.insert(auditLog).values({
              actorId: agentId,
              action: operation,
              ip: r.ip,
              requestId: r.id,
              meta: {
                bookingId: clientRef,
                modelId: input.modelId,
                quantity: input.quantity,
                total: input.total,
              },
            });
          });
        }
        try {
          const result = await coreDeviceCall(() =>
            core.createDeviceBooking(
              {
                ...input,
                agentId,
                clientRef,
                deadline: new Date(
                  Date.now() + config.CORE_CREATE_DEADLINE_SECONDS * 1000,
                ).toISOString(),
              },
              context(r),
            ),
          );
          return await reply.code(replayed || result.replayed ? 200 : 201).send(result.booking);
        } catch (error) {
          // A Core rejection means nothing was booked: free the key. A 503 keeps it, so a retry
          // re-sends the same clientRef and Core replays instead of booking twice.
          if (!replayed && error instanceof ApplicationError && error.status !== 503)
            await idem.delete(agentId, key);
          if (error instanceof ApplicationError && error.status === 503)
            return await reply
              .header("Retry-After", "1")
              .code(503)
              .type("application/problem+json")
              .send(mapError(error, r.id));
          throw error;
        }
      } finally {
        await idem.release(agentId, key, token);
      }
    },
  );
}
