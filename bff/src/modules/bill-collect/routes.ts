import { randomUUID } from "node:crypto";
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
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import { sessionCookie, type Session } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";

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
  };
}

export type ServiceRouteDeps = {
  database: Database;
  redis: Redis;
  config: Config;
  factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin">;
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
  deps: ServiceRouteDeps,
) {
  const { database, redis, config, factors } = deps;
  const sessions = new WeakMap<object, Session>();
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS);
  const session = (r: object) => sessions.get(r)!;
  const agentId = (r: object) => session(r).agentId;
  const audit = (r: { id: string }, action: string, target?: string) => ({
    actorId: agentId(r),
    action,
    requestId: r.id,
    target,
  });

  app.addHook("preValidation", async (r, reply) => {
    const { session, profile } = await factors.current(r.cookies[sessionCookie], true);
    if (!profile.entitlements.some((item) => item.enabled && item.serviceCode === serviceCode))
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    const { bucket, limit } = r.routeOptions.config as RouteLimitConfig;
    if (bucket && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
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
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
    sessions.set(r, session);
  });

  async function executeIdempotent<TBody extends { tpin?: string }, TResult>({
    request,
    reply,
    operation,
    normalizeKey = false,
    auditMeta,
    submit,
  }: {
    request: IdempotentRequest<TBody>;
    reply: FastifyReply;
    operation: string;
    normalizeKey?: boolean;
    auditMeta: (payload: WithoutTpin<TBody>) => Record<string, unknown>;
    submit: (args: {
      agentId: string;
      payload: WithoutTpin<TBody>;
      clientRef: string;
    }) => Promise<{ resource: TResult; replayed: boolean }>;
  }) {
    const id = agentId(request);
    const rawKey = request.headers["idempotency-key"];
    const key = normalizeKey ? rawKey.toLowerCase() : rawKey;
    const { tpin, ...rest } = request.body as { tpin?: string } & Record<string, unknown>;
    const payload = rest as WithoutTpin<TBody>;
    await factors.verifyTpin(
      session(request),
      tpin,
      { requestId: request.id, ip: request.ip },
      key,
    );
    const hash = requestHash(payload);
    const lock = await idem.acquire(id, key);
    if (!lock) {
      reply.header("Retry-After", "1");
      throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress");
    }
    try {
      const existing = await idem.find(id, key);
      if (
        existing &&
        (existing.operation !== operation || existing.requestHash !== hash || !existing.resourceId)
      )
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Payment details changed");
      const clientRef = existing?.resourceId ?? randomUUID();
      if (!existing) {
        const createdAt = new Date();
        await database.db.transaction(async (tx) => {
          await idem.insert(tx, {
            agentId: id,
            key,
            operation,
            requestHash: hash,
            resourceId: clientRef,
            responseStatus: 201,
            createdAt,
            expiresAt: new Date(createdAt.getTime() + config.IDEMPOTENCY_TTL_SECONDS * 1000),
          });
          await tx.insert(auditLog).values({
            ...audit(request, operation, clientRef),
            meta: auditMeta(payload),
          });
        });
      }
      try {
        const result = await submit({ agentId: id, payload, clientRef });
        return await reply.code(existing || result.replayed ? 200 : 201).send(result.resource);
      } catch (error) {
        if (!existing && error instanceof ApplicationError && error.status < 500)
          await idem.delete(id, key);
        if (error instanceof ApplicationError && error.status === 503)
          reply.header("Retry-After", "1");
        throw error;
      }
    } finally {
      await idem.release(id, key, lock);
    }
  }

  return { session, agentId, audit, executeIdempotent };
}
