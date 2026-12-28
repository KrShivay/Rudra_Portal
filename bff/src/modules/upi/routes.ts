import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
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
  createUpiCollectionSchema,
  createDynamicQrSchema,
  dynamicQrSchema,
  dynamicQrPageSchema,
  dynamicQrLimitsSchema,
  upiCollectionPageSchema,
  upiCollectionParamsSchema,
  upiCollectionQuerySchema,
  upiCollectionSchema,
  upiLimitsSchema,
  upiQuoteRequestSchema,
  upiQuoteSchema,
} from "../../core/contract/upi.js";
import type { Config } from "../../platform/config.js";
import { auditLog } from "../../platform/db-schema.js";
import type { Database } from "../../platform/db.js";
import { ApplicationError, moneyProblemSchema, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { outcomeMessage } from "../../platform/messages/index.js";
import { assertServiceEnabled, type ServiceCatalogueStore } from "../../platform/service-access.js";
import { callMoneySubmit, createMoneySubmitter } from "../../platform/money-create.js";
import type { Session } from "../../platform/session.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
// Core business outcomes the agent can act on; anything else is a generic rejection.
const coreMessages = new Map([
  ["UPI_SERVICE_DISABLED", "UPI cash withdrawal is not enabled for your account"],
  ["UPI_LIMIT_EXCEEDED", "The daily UPI cash withdrawal limit is reached"],
  ["UPI_MOBILE_INVALID", "Enter a valid customer mobile number"],
  ["UPI_QR_EXPIRED", "The QR has expired"],
  ["UPI_DUPLICATE_COLLECTION", "A QR for this customer and amount is already waiting for payment"],
  ["UPI_COLLECTION_NOT_FOUND", "Collection not found"],
  ["UPI_STATE_INVALID", "The collection can no longer be cancelled"],
  ["AMOUNT_OUT_OF_RANGE", "The amount is outside the allowed limits"],
  ["QUOTE_INVALID", "The fee changed. Check the amount and try again"],
  ["IDEMPOTENCY_CONFLICT", "Idempotency conflict"],
]);
const upiCollectionResponseSchema = upiCollectionSchema.extend({
  message: z.string().optional(),
});
const tpinField = z
  .string()
  .regex(/^\d{6}$/, "FIELD_ENTER_TPIN")
  .optional()
  .describe("Required at submit and on idempotent replay. Missing values return TPIN_REQUIRED.");
const createCollectionBody = createUpiCollectionSchema
  .omit({ clientRef: true })
  .extend({ tpin: tpinField });
const createDynamicQrBody = createDynamicQrSchema
  .omit({ clientRef: true })
  .extend({ tpin: tpinField });
const dynamicQrResponseSchema = dynamicQrSchema.extend({ message: z.string().optional() });
const idempotencyHeaders = z
  .object({ "idempotency-key": z.uuid(), traceparent: z.string().optional() })
  .passthrough();
const createOperation = "upi.collection.created";
const cancelOperation = "upi.collection.cancelled";
const rate = `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`;

async function coreUpiCall<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = coreMessages.get(error.code);
      if (error.code === "AMOUNT_OUT_OF_RANGE" || error.code === "UPI_MOBILE_INVALID")
        throw new ApplicationError(error.status, error.code, message ?? error.code, {
          reason: "UPI_CORE_AMOUNT_OR_MOBILE_REJECTED",
          fieldErrors:
            error.code === "AMOUNT_OUT_OF_RANGE"
              ? { amount: "FIELD_PG_AMOUNT_RANGE" }
              : { customerMobile: "FIELD_CUSTOMER_MOBILE" },
        });
      if (message && error.code === "IDEMPOTENCY_CONFLICT")
        throw new ApplicationError(error.status, "IDEMPOTENCY_CONFLICT", message, {
          reason: "CORE_UPI_IDEMPOTENCY_CONFLICT",
        });
      if (message)
        throw new ApplicationError(error.status, error.code, message, {
          reason: "UPI_CORE_RECOGNIZED_PROBLEM",
        });
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
        reason: "UPI_CORE_UNMAPPED_PROBLEM",
      });
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
        reason: "CORE_UPI_CALL_UNAVAILABLE",
      });
    throw error;
  }
}

export async function registerUpiRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      | "getUpiLimits"
      | "quoteUpi"
      | "createUpiCollection"
      | "listUpiCollections"
      | "getUpiCollection"
      | "cancelUpiCollection"
      | "getDynamicQrLimits"
      | "createDynamicQr"
      | "getDynamicQr"
      | "listDynamicQr"
    >;
    database: Database;
    redis: Redis;
    config: Config;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    events?: { scheduleStandaloneCheck?(id: string, attempt: number): Promise<void> };
    serviceCatalogue?: ServiceCatalogueStore;
  },
) {
  const { core, redis, config } = deps;
  const idem = createIdempotencyStore(deps.database, redis, config.IDEMPOTENCY_LOCK_MS, app.log);
  const submitMoney = createMoneySubmitter(deps.database, redis, config, app.log);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  const access = new WeakMap<FastifyRequest, Session>();
  const context = (r: FastifyRequest) => ({
    requestId: r.id,
    ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
  });
  const historyOperations = new Set([
    "listUpiCollections",
    "getUpiCollection",
    "cancelUpiCollection",
    "listDynamicQr",
    "getDynamicQr",
  ]);
  const idempotentOperations = new Set(["createUpiCollection", "createDynamicQr"]);
  api.addHook("preValidation", async (request, reply) => {
    const write = request.method === "POST";
    const { session, profile } = await currentFor(request, true);
    const operation = request.routeOptions.schema?.operationId;
    if (!operation || !historyOperations.has(operation)) {
      const rawKey = request.headers["idempotency-key"];
      await assertServiceEnabled("UPI_SERVICE_DISABLED", {
        serviceCode: "upi",
        agentId: session.agentId,
        catalogue: deps.serviceCatalogue,
        entitlements: profile.entitlements,
        idempotency:
          operation && idempotentOperations.has(operation) && typeof rawKey === "string"
            ? { idem, key: rawKey }
            : undefined,
      });
    }
    const money = operation === "createUpiCollection" || operation === "createDynamicQr";
    const required = money
      ? profile.required
      : profile.required.filter((item) => item !== "tpin_setup");
    if (write && required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        reason: "UPI_ACCOUNT_SETUP_INCOMPLETE",
        required,
      });
    if (money && profile.moneyBlockedUntil && profile.moneyBlockedUntil.getTime() > Date.now()) {
      reply.header(
        "Retry-After",
        String(Math.ceil((profile.moneyBlockedUntil.getTime() - Date.now()) / 1000)),
      );
      throw new ApplicationError(403, "MONEY_COOLDOWN", "Money transactions temporarily blocked", {
        reason: "UPI_MONEY_COOLDOWN_ACTIVE",
      });
    }
    const bucket = write ? "write" : "read";
    const key = `rl:upi:${bucket}:${session.agentId}`;
    const count = Number(await redis.eval(rate, 1, key, 60));
    if (count > (write ? config.MONEY_AGENT_LIMIT : 240)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "UPI_ROUTE_QUOTA_EXCEEDED",
      });
    }
    access.set(request, session);
  });

  api.get(
    "/limits",
    {
      schema: { operationId: "getUpiLimits", response: { 200: upiLimitsSchema, ...errors } },
    },
    (r) => coreUpiCall(() => core.getUpiLimits(access.get(r)!.agentId, context(r))),
  );

  api.post(
    "/quote",
    {
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "quoteUpi",
        body: upiQuoteRequestSchema,
        response: { 200: upiQuoteSchema, ...errors },
      },
    },
    (r) => coreUpiCall(() => core.quoteUpi(access.get(r)!.agentId, r.body, context(r))),
  );

  api.get(
    "/collections",
    {
      schema: {
        operationId: "listUpiCollections",
        querystring: upiCollectionQuerySchema,
        response: { 200: upiCollectionPageSchema, ...errors },
      },
    },
    (r) => coreUpiCall(() => core.listUpiCollections(access.get(r)!.agentId, r.query, context(r))),
  );

  api.get(
    "/collections/:id",
    {
      schema: {
        operationId: "getUpiCollection",
        params: upiCollectionParamsSchema,
        response: { 200: upiCollectionResponseSchema, ...errors },
      },
    },
    async (r) => {
      const collection = await coreUpiCall(() =>
        core.getUpiCollection(access.get(r)!.agentId, r.params.id, context(r)),
      );
      return {
        ...collection,
        message: outcomeMessage(
          "upi",
          collection.status,
          r.headers["accept-language"],
          collection.reason?.code,
        ),
      };
    },
  );

  api.post(
    "/collections/:id/cancel",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "cancelUpiCollection",
        params: upiCollectionParamsSchema,
        response: { 200: upiCollectionResponseSchema, ...errors },
      },
    },
    async (r) => {
      const agentId = access.get(r)!.agentId;
      const collection = await coreUpiCall(() =>
        core.cancelUpiCollection(agentId, r.params.id, context(r)),
      );
      await deps.database.db.insert(auditLog).values({
        actorId: agentId,
        action: cancelOperation,
        ip: r.ip,
        requestId: r.id,
        target: collection.id,
      });
      return {
        ...collection,
        message: outcomeMessage(
          "upi",
          collection.status,
          r.headers["accept-language"],
          collection.reason?.code,
        ),
      };
    },
  );

  function present<
    T extends {
      status: z.infer<typeof upiCollectionSchema>["status"];
      reason: { code: string } | null;
    },
  >(collection: T, request: FastifyRequest) {
    return {
      ...collection,
      message: outcomeMessage(
        "upi",
        collection.status,
        request.headers["accept-language"],
        collection.reason?.code,
      ),
    };
  }

  async function submit<T extends z.infer<typeof dynamicQrSchema>>(
    r: FastifyRequest,
    reply: FastifyReply,
    key: string,
    tpin: string | undefined,
    input: { amount: number; payable: number },
    operation: string,
    schema: z.ZodType<T>,
    create: (agentId: string, clientRef: string) => Promise<{ collection: T; replayed: boolean }>,
  ) {
    const session = access.get(r)!;
    const agentId = session.agentId;
    await deps.factors.verifyTpin(session, tpin, { requestId: r.id, ip: r.ip }, key);
    return submitMoney({
      agentId,
      key,
      operation,
      input,
      reply,
      schema,
      audit: (clientRef) => ({
        actorId: agentId,
        action: operation,
        ip: r.ip,
        requestId: r.id,
        meta: { clientRef, amount: input.amount, payable: input.payable },
      }),
      present: (collection) => present(collection, r),
      conflictMessage: "Idempotency conflict",
      reconcile: { service: "upi", scheduleCheck: deps.events?.scheduleStandaloneCheck },
      submit: async (clientRef) => {
        const result = await coreUpiCall(() => callMoneySubmit(() => create(agentId, clientRef)));
        return { resource: result.collection, replayed: result.replayed };
      },
    });
  }

  api.post(
    "/collections",
    {
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "createUpiCollection",
        headers: idempotencyHeaders,
        body: createCollectionBody,
        response: {
          200: upiCollectionResponseSchema,
          201: upiCollectionResponseSchema,
          ...errors,
          500: moneyProblemSchema,
        },
      },
    },
    (r, reply) => {
      const { tpin, ...input } = r.body;
      return submit(
        r,
        reply,
        normalizeIdempotencyKey(r.headers["idempotency-key"]),
        tpin,
        input,
        createOperation,
        upiCollectionResponseSchema,
        (agentId, clientRef) =>
          core.createUpiCollection(agentId, { ...input, clientRef }, context(r)),
      );
    },
  );

  api.get(
    "/dynamic-qr/limits",
    {
      schema: {
        operationId: "getDynamicQrLimits",
        response: { 200: dynamicQrLimitsSchema, ...errors },
      },
    },
    (r) => coreUpiCall(() => core.getDynamicQrLimits(access.get(r)!.agentId, context(r))),
  );
  api.get(
    "/dynamic-qr",
    {
      schema: {
        operationId: "listDynamicQr",
        querystring: upiCollectionQuerySchema,
        response: { 200: dynamicQrPageSchema, ...errors },
      },
    },
    (r) => coreUpiCall(() => core.listDynamicQr(access.get(r)!.agentId, r.query, context(r))),
  );
  api.get(
    "/dynamic-qr/:id",
    {
      schema: {
        operationId: "getDynamicQr",
        params: upiCollectionParamsSchema,
        response: { 200: dynamicQrResponseSchema, ...errors },
      },
    },
    async (r) =>
      present(
        await coreUpiCall(() => core.getDynamicQr(access.get(r)!.agentId, r.params.id, context(r))),
        r,
      ),
  );
  api.post(
    "/dynamic-qr",
    {
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "createDynamicQr",
        headers: idempotencyHeaders,
        body: createDynamicQrBody,
        response: {
          200: dynamicQrResponseSchema,
          201: dynamicQrResponseSchema,
          ...errors,
          500: moneyProblemSchema,
        },
      },
    },
    (r, reply) => {
      const { tpin, ...input } = r.body;
      return submit(
        r,
        reply,
        normalizeIdempotencyKey(r.headers["idempotency-key"]),
        tpin,
        input,
        "upi.dynamic_qr.created",
        dynamicQrResponseSchema,
        (agentId, clientRef) => core.createDynamicQr(agentId, { ...input, clientRef }, context(r)),
      );
    },
  );
}
