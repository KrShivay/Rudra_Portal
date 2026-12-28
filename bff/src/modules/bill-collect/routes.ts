import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import { z } from "zod";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
} from "../../core/contract/client.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { createMoneySubmitter } from "../../platform/money-create.js";
import { assertServiceEnabled, type ServiceCatalogueStore } from "../../platform/service-access.js";
import type { Session } from "../../platform/session.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";

export const routeErrors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  413: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};

export const tpinSchema = z
  .string()
  .regex(/^\d{6}$/)
  .optional();

export const idempotencyHeadersSchema = z.object({ "idempotency-key": z.uuid() }).passthrough();

export const requestContext = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

/** Maps Core client errors to BFF ApplicationError responses using module-specific 4xx messages. */
export function createCoreCaller(coreMessages: ReadonlyMap<string, string>) {
  return async function coreCall<T>(load: () => Promise<T>): Promise<T> {
    try {
      return await load();
    } catch (error) {
      if (error instanceof CoreProblemError && error.status < 500) {
        const message = coreMessages.get(error.code);
        if (message && error.code === "IDEMPOTENCY_CONFLICT")
          throw new ApplicationError(error.status, "IDEMPOTENCY_CONFLICT", message, {
            reason: "CORE_MAPPED_IDEMPOTENCY_CONFLICT",
          });
        if (message)
          throw new ApplicationError(error.status, error.code, message, {
            reason: "BILL_COLLECT_CORE_RECOGNIZED_PROBLEM",
          });
        throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
          reason: "BILL_COLLECT_CORE_UNMAPPED_PROBLEM",
        });
      }
      if (
        error instanceof CoreUnavailableError ||
        error instanceof CoreOutcomeUnknownError ||
        error instanceof CoreProblemError
      )
        throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
          reason: "CORE_MAPPED_CALL_UNAVAILABLE",
        });
      throw error;
    }
  };
}

export type ServiceRouteDeps = {
  database: Database;
  redis: Redis;
  config: Config;
  factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin">;
  events?: { scheduleStandaloneCheck?(id: string, attempt: number): Promise<void> };
  serviceCatalogue?: ServiceCatalogueStore;
};

export type RouteLimitConfig = {
  bucket?: string;
  limit?: number;
};

type WithoutTpin<T> = T extends unknown ? Omit<T, "tpin"> : never;

type IdempotentRequest<TBody extends { tpin?: string }> = {
  id: string;
  ip: string;
  headers: { "idempotency-key": string };
  body: TBody;
};

/**
 * Registers shared entitlement, setup-requirement, and Redis rate-limit preValidation checks
 * and returns session/audit helpers plus an idempotent TPIN-gated creation runner.
 */
export function createServiceContext(
  app: FastifyInstance,
  serviceCode: "cms" | "insurance" | "pg",
  deps: ServiceRouteDeps & {
    factors: Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
  },
) {
  const { database, redis, config, factors } = deps;
  const currentFor = resolveCurrentFor(factors.current, factors.currentFor);
  const sessions = new WeakMap<object, Session>();
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS, app.log);
  const submitMoney = createMoneySubmitter(database, redis, config, app.log);
  const session = (r: object) => sessions.get(r)!;
  const agentId = (r: object) => session(r).agentId;
  const audit = (r: { id: string }, action: string, target?: string) => ({
    actorId: agentId(r),
    action,
    requestId: r.id,
    target,
  });

  const historyOperations = new Set([
    "listPgPayments",
    "getPgPayment",
    "getPgCreditRequest",
    "listPgReports",
    "getPgReport",
    "exportPgReport",
    "listPgImpsTransfers",
    "getPgImpsTransfer",
    "getPgTopUp",
    "listLicPayments",
    "getLicPayment",
    "listCmsPayments",
    "getCmsPayment",
    "findCmsDeposition",
    "getCmsDeposition",
  ]);
  const idempotentOperations = new Set([
    "payCms",
    "payLicPremium",
    "createPgSession",
    "createPgSettlement",
    "createPgCreditRequest",
    "createPgImpsTransfer",
    "createPgIntraTransfer",
    "createPgInterTransfer",
    "createPgTopUp",
    "verifyPgImpsBeneficiary",
    "initiateCmsDeposition",
  ]);
  app.addHook("preValidation", async (r, reply) => {
    const { session, profile } = await currentFor(r, true);
    const operation = r.routeOptions.schema?.operationId;
    if (!operation || !historyOperations.has(operation)) {
      const rawKey = r.headers["idempotency-key"];
      await assertServiceEnabled("BILL_COLLECT_SERVICE_DISABLED", {
        serviceCode,
        agentId: session.agentId,
        catalogue: deps.serviceCatalogue,
        entitlements: profile.entitlements,
        idempotency:
          operation && idempotentOperations.has(operation) && typeof rawKey === "string"
            ? { idem, key: rawKey }
            : undefined,
      });
    }
    const { bucket, limit } = r.routeOptions.config as RouteLimitConfig;
    if (bucket && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        reason: "BILL_COLLECT_ACCOUNT_SETUP_INCOMPLETE",
        required: profile.required,
      });
    const key = `rl:${serviceCode}:${bucket ?? "read"}:${session.agentId}`;
    const count = Number(
      await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
        1,
        key,
      ),
    );
    if (count > (limit ?? 240)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "BILL_COLLECT_ROUTE_QUOTA_EXCEEDED",
      });
    }
    sessions.set(r, session);
  });

  async function executeIdempotent<TBody extends { tpin?: string }, TResult>({
    request,
    reply,
    operation,
    normalizeKey = true,
    auditMeta,
    schema,
    submit,
    present,
  }: {
    request: IdempotentRequest<TBody>;
    reply: FastifyReply;
    operation: string;
    normalizeKey?: boolean;
    auditMeta: (payload: WithoutTpin<TBody>) => Record<string, unknown>;
    schema: z.ZodType<TResult>;
    present?: (resource: TResult, replayed: boolean) => TResult;
    submit: (args: {
      agentId: string;
      payload: WithoutTpin<TBody>;
      clientRef: string;
    }) => Promise<{ resource: TResult; replayed: boolean }>;
  }) {
    const id = agentId(request);
    const rawKey = request.headers["idempotency-key"];
    const key = normalizeKey ? normalizeIdempotencyKey(rawKey) : rawKey;
    const { tpin, ...rest } = request.body as { tpin?: string } & Record<string, unknown>;
    const payload = rest as WithoutTpin<TBody>;
    await factors.verifyTpin(
      session(request),
      tpin,
      { requestId: request.id, ip: request.ip },
      key,
    );
    return submitMoney({
      agentId: id,
      key,
      operation,
      input: payload,
      audit: (clientRef) => ({ ...audit(request, operation, clientRef), meta: auditMeta(payload) }),
      reply,
      schema,
      submit: (clientRef) => submit({ agentId: id, payload, clientRef }),
      present,
      conflictMessage: "Payment details changed",
      reconcile: {
        service: serviceCode,
        scheduleCheck: deps.events?.scheduleStandaloneCheck,
      },
    });
  }

  return { session, agentId, audit, executeIdempotent };
}
