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
import { ApplicationError, moneyProblemSchema, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore } from "../../platform/idempotency.js";
import { outcomeMessage } from "../../platform/messages/index.js";
import { callMoneySubmit, createMoneySubmitter } from "../../platform/money-create.js";
import { assertServiceEnabled, type ServiceCatalogueStore } from "../../platform/service-access.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";

import { registerDeviceDispatchRoutes, type DeviceDispatchCore } from "./dispatch-routes.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const deviceBookingResponseSchema = deviceBookingDetailSchema.extend({
  message: z.string().optional(),
});
const coreMessages = new Map([
  ["DEVICE_NOT_FOUND", "Device model not found"],
  ["DEVICE_UNAVAILABLE", "This device is not available right now"],
  ["DEVICE_PRICE_CHANGED", "The price changed. Refresh the catalogue and try again"],
  ["DEVICE_BOOKING_NOT_FOUND", "Booking not found"],
]);
const operation = "device.booking.created";
const rate = `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`;

async function coreDeviceCall<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = coreMessages.get(error.code);
      if (message)
        throw new ApplicationError(error.status, error.code, message, {
          reason: "DEVICES_CORE_RECOGNIZED_PROBLEM",
        });
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
        reason: "DEVICES_CORE_UNMAPPED_PROBLEM",
      });
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
        reason: "CORE_DEVICE_CALL_UNAVAILABLE",
      });
    throw error;
  }
}

export async function registerDeviceRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      "listDeviceCatalogue" | "createDeviceBooking" | "listDeviceBookings" | "getDeviceBooking"
    > &
      DeviceDispatchCore;
    database: Database;
    redis: Redis;
    config: Config;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    serviceCatalogue?: ServiceCatalogueStore;
  },
  appSurface = false,
) {
  const { core, redis, config } = deps;
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  const idem = createIdempotencyStore(deps.database, redis, config.IDEMPOTENCY_LOCK_MS, app.log);
  const submitMoney = createMoneySubmitter(deps.database, redis, config, app.log);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const access = new WeakMap<
    FastifyRequest,
    {
      agentId: string;
      role: string;
      session: Awaited<ReturnType<typeof deps.factors.current>>["session"];
    }
  >();
  const context = (r: FastifyRequest) => ({
    requestId: r.id,
    ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
  });
  const historyOperations = new Set([
    "listDeviceBookings",
    "getDeviceBooking",
    "listDeviceSubscriptions",
    "listDeviceDispatches",
    "getDeviceDispatch",
    "findDeviceDispatch",
  ]);
  const idempotentOperations = new Set(["createDeviceBooking", "dispatchDevices"]);
  // Devices are sold to AePS agents (RD and mATM hardware), so the AePS entitlement gates them.
  api.addHook("preValidation", async (request, reply) => {
    const write =
      request.method === "POST" &&
      !request.routeOptions.url?.endsWith("/dispatch-recipients/lookup");
    const { session, profile } = await currentFor(request, true);
    const operation = request.routeOptions.schema?.operationId;
    if (!operation || !historyOperations.has(operation)) {
      const rawKey = request.headers["idempotency-key"];
      await assertServiceEnabled("DEVICES_AEPS_SERVICE_DISABLED", {
        serviceCode: "aeps",
        agentId: session.agentId,
        catalogue: deps.serviceCatalogue,
        entitlements: profile.entitlements,
        idempotency:
          operation && idempotentOperations.has(operation) && typeof rawKey === "string"
            ? { idem, key: rawKey }
            : undefined,
      });
    }
    if (write && profile.required.length) {
      const only = profile.required.every((item) => item === "tpin_setup");
      throw new ApplicationError(
        403,
        only ? "TPIN_SETUP_REQUIRED" : "SETUP_REQUIRED",
        "Account setup required",
        { reason: "DEVICES_ACCOUNT_SETUP_INCOMPLETE", required: profile.required },
      );
    }
    const key = write ? `rl:money:${session.agentId}` : `rl:devices:read:${session.agentId}`;
    const count = Number(await redis.eval(rate, 1, key, write ? config.MONEY_WINDOW_SECONDS : 60));
    if (count > (write ? config.MONEY_AGENT_LIMIT : 120)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "DEVICES_ROUTE_QUOTA_EXCEEDED",
      });
    }
    if (write && profile.moneyBlockedUntil && profile.moneyBlockedUntil.getTime() > Date.now()) {
      reply.header(
        "Retry-After",
        String(Math.ceil((profile.moneyBlockedUntil.getTime() - Date.now()) / 1000)),
      );
      throw new ApplicationError(403, "MONEY_COOLDOWN", "Money transactions temporarily blocked", {
        reason: "DEVICES_MONEY_COOLDOWN_ACTIVE",
      });
    }
    access.set(request, { agentId: session.agentId, role: profile.role, session });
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
        response: { 200: deviceBookingResponseSchema, ...errors },
      },
    },
    async (r) => {
      const booking = await coreDeviceCall(() =>
        core.getDeviceBooking(access.get(r)!.agentId, r.params.id, context(r)),
      );
      return {
        ...booking,
        message: outcomeMessage("device_booking", booking.status, r.headers["accept-language"]),
      };
    },
  );

  registerDeviceDispatchRoutes(app, deps, (request) => access.get(request)!);

  if (!appSurface) {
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
          response: {
            200: deviceBookingResponseSchema,
            201: deviceBookingResponseSchema,
            ...errors,
            500: moneyProblemSchema,
          },
        },
      },
      async (r, reply) => {
        const { agentId, session } = access.get(r)!;
        const key = r.headers["idempotency-key"];
        const { tpin, ...input } = r.body;
        // Verified on every request, including idempotent retries; never hashed, stored or logged.
        await deps.factors.verifyTpin(session, tpin, { requestId: r.id, ip: r.ip }, key);
        return submitMoney({
          agentId,
          key,
          operation,
          input,
          audit: (clientRef) => ({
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
          }),
          reply,
          schema: deviceBookingResponseSchema,
          present: (booking) => ({
            ...booking,
            message: outcomeMessage("device_booking", booking.status, r.headers["accept-language"]),
          }),
          conflictMessage: "Idempotency conflict",
          submit: async (clientRef) => {
            const result = await coreDeviceCall(() =>
              callMoneySubmit(() =>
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
              ),
            );
            return { resource: result.booking, replayed: result.replayed };
          },
        });
      },
    );
  }
}
