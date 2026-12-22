import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { CoreProblemError, type CoreClient } from "../../core/contract/client.js";
import {
  deviceDispatchInputSchema,
  deviceDispatchMobileSchema,
  deviceDispatchPageSchema,
  deviceDispatchRecipientSchema,
  deviceDispatchSchema,
  deviceSubscriptionPageSchema,
} from "../../core/contract/device-dispatch.js";
import { deviceBookingQuerySchema } from "../../core/contract/devices.js";
import { ApplicationError, logRequestFailure, moneyProblemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { selectMessageLanguage, userMessage } from "../../platform/messages/index.js";
import { callMoneySubmit, createMoneySubmitter } from "../../platform/money-create.js";
import {
  createCoreCaller,
  idempotencyHeadersSchema,
  requestContext,
  routeErrors,
  tpinSchema,
  type ServiceRouteDeps,
} from "../bill-collect/routes.js";

export type DeviceDispatchCore = Pick<
  CoreClient,
  | "listDeviceSubscriptions"
  | "lookupDispatchRecipient"
  | "dispatchDevices"
  | "listDeviceDispatches"
  | "getDeviceDispatch"
>;

const coreCall = createCoreCaller(
  new Map([
    ["DEVICE_DISPATCH_FORBIDDEN", "Distributor access required"],
    ["DEVICE_DISPATCH_RECIPIENT_NOT_FOUND", "Sub-agent not found"],
    ["DEVICE_DISPATCH_ORDER_NOT_FOUND", "Purchased order not found"],
    ["DEVICE_DISPATCH_NOT_FOUND", "Dispatch not found"],
    ["IDEMPOTENCY_CONFLICT", "Dispatch details changed"],
  ]),
);
const operation = "device.dispatch.created";
const receipt = deviceDispatchSchema.extend({ message: z.string() });
const pending = z.object({
  status: z.literal("pending"),
  message: z.string(),
  requestId: z.string(),
});
const language = (r: FastifyRequest) => selectMessageLanguage(r.headers["accept-language"]);

export function registerDeviceDispatchRoutes(
  app: FastifyInstance,
  { core, database, redis, config, factors }: ServiceRouteDeps & { core: DeviceDispatchCore },
  access: (r: FastifyRequest) => {
    agentId: string;
    role: string;
    session: Awaited<ReturnType<ServiceRouteDeps["factors"]["current"]>>["session"];
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS, app.log);
  const submitMoney = createMoneySubmitter(database, redis, config, app.log);
  const distributor = (r: FastifyRequest) => {
    const caller = access(r);
    if (caller.role !== "distributor")
      throw new ApplicationError(403, "DEVICE_DISPATCH_FORBIDDEN", "Distributor access required", {
        reason: "DEVICES_DISPATCH_ROLE_REQUIRED",
      });
    return caller;
  };
  const present = (r: FastifyRequest, dispatch: z.infer<typeof deviceDispatchSchema>) => ({
    ...dispatch,
    message: userMessage("DEVICE_DISPATCH_CREATED", language(r)),
  });

  api.get(
    "/subscriptions",
    {
      schema: {
        operationId: "listDeviceSubscriptions",
        querystring: deviceBookingQuerySchema,
        response: { 200: deviceSubscriptionPageSchema, ...routeErrors },
      },
    },
    (r) =>
      coreCall(() => core.listDeviceSubscriptions(access(r).agentId, r.query, requestContext(r))),
  );

  api.post(
    "/dispatch-recipients/lookup",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "lookupDispatchRecipient",
        body: deviceDispatchMobileSchema,
        response: { 200: deviceDispatchRecipientSchema, ...routeErrors },
      },
    },
    (r) =>
      coreCall(() =>
        core.lookupDispatchRecipient(distributor(r).agentId, r.body, requestContext(r)),
      ),
  );

  api.get(
    "/dispatches",
    {
      schema: {
        operationId: "listDeviceDispatches",
        querystring: deviceBookingQuerySchema,
        response: { 200: deviceDispatchPageSchema, ...routeErrors },
      },
    },
    (r) =>
      coreCall(() => core.listDeviceDispatches(distributor(r).agentId, r.query, requestContext(r))),
  );

  api.get(
    "/dispatches/:id",
    {
      schema: {
        operationId: "getDeviceDispatch",
        params: z.object({ id: z.uuid() }),
        response: { 200: receipt, ...routeErrors },
      },
    },
    async (r, reply) => {
      reply.header("Cache-Control", "no-store");
      const dispatch = await coreCall(() =>
        core.getDeviceDispatch(distributor(r).agentId, r.params.id, requestContext(r)),
      );
      return present(r, dispatch);
    },
  );

  api.get(
    "/dispatches/by-key/:key",
    {
      schema: {
        operationId: "findDeviceDispatch",
        params: z.object({ key: z.uuid() }),
        response: { 200: z.object({ dispatch: receipt.nullable() }), ...routeErrors },
      },
    },
    async (r, reply) => {
      reply.header("Cache-Control", "no-store");
      const { agentId } = distributor(r);
      const row = await idem.find(agentId, normalizeIdempotencyKey(r.params.key));
      if (row?.operation !== operation || !row.resourceId) return { dispatch: null };
      const dispatch = await coreCall(async () => {
        try {
          return await core.getDeviceDispatch(agentId, row.resourceId!, requestContext(r));
        } catch (error) {
          if (
            error instanceof CoreProblemError &&
            error.status === 404 &&
            error.code === "DEVICE_DISPATCH_NOT_FOUND"
          )
            return null;
          throw error;
        }
      });
      return { dispatch: dispatch && present(r, dispatch) };
    },
  );

  api.post(
    "/dispatches",
    {
      bodyLimit: 4096,
      schema: {
        operationId: "dispatchDevices",
        headers: idempotencyHeadersSchema,
        body: deviceDispatchInputSchema.extend({ tpin: tpinSchema }),
        response: {
          200: receipt,
          201: receipt,
          202: pending,
          ...routeErrors,
          500: moneyProblemSchema,
        },
      },
    },
    async (r, reply) => {
      const { agentId, session } = distributor(r);
      const key = normalizeIdempotencyKey(r.headers["idempotency-key"]);
      const { tpin, ...input } = r.body;
      await factors.verifyTpin(session, tpin, { requestId: r.id, ip: r.ip }, key);
      try {
        return await submitMoney({
          agentId,
          key,
          operation,
          input,
          reply,
          schema: receipt,
          present: (resource) => present(r, resource),
          conflictMessage: "Dispatch details changed",
          audit: (clientRef) => ({
            actorId: agentId,
            action: operation,
            ip: r.ip,
            requestId: r.id,
            meta: { dispatchId: clientRef, bookingId: input.bookingId, quantity: input.quantity },
          }),
          submit: async (clientRef) => {
            const result = await coreCall(() =>
              callMoneySubmit(async () => {
                try {
                  return await core.dispatchDevices(
                    agentId,
                    { ...input, clientRef },
                    requestContext(r),
                  );
                } catch (error) {
                  if (
                    error instanceof CoreProblemError &&
                    error.code === "DEVICE_DISPATCH_QUANTITY_UNAVAILABLE"
                  )
                    throw new ApplicationError(
                      409,
                      "DEVICE_DISPATCH_QUANTITY_UNAVAILABLE",
                      "Quantity exceeds remaining stock",
                      {
                        reason: "DEVICES_DISPATCH_STOCK_CHANGED",
                        fieldErrors: { quantity: "FIELD_DEVICE_DISPATCH_QUANTITY_AVAILABLE" },
                      },
                    );
                  throw error;
                }
              }),
            );
            return { resource: present(r, result.dispatch), replayed: result.replayed };
          },
        });
      } catch (error) {
        if (!(error instanceof ApplicationError) || error.code !== "OUTCOME_UNKNOWN") throw error;
        logRequestFailure(r, error, error);
        return reply.code(202).send({
          status: "pending",
          message: userMessage("DEVICE_DISPATCH_PENDING", language(r)),
          requestId: r.id,
        });
      }
    },
  );
}
