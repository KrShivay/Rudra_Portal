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
  pgAccountSchema,
  pgAccountsSchema,
  pgAccountStatusSchema,
  pgAddAccountSchema,
  pgBinRequestSchema,
  pgCardSchema,
  pgConfigSchema,
  pgHistoryQuerySchema,
  pgHistorySchema,
  pgIdSchema,
  pgPaymentRequestSchema,
  pgPaymentSchema,
  pgQuoteRequestSchema,
  pgQuoteSchema,
  pgSessionSchema,
  pgVerifyAccountSchema,
} from "../../core/contract/pg.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import { sessionCookie, type Session } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  413: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const coreMessages = new Map([
  ["PG_BIN_UNSUPPORTED", "This card is not supported"],
  ["PG_PAYMENT_NOT_FOUND", "Payment not found"],
  ["PG_ACCOUNT_NOT_FOUND", "Beneficiary not found"],
  ["PG_ACCOUNT_NOT_ACTIVE", "Choose a verified, active beneficiary"],
  ["PG_ACCOUNT_LIMIT", "The beneficiary limit was reached"],
  ["PG_OTP_EXPIRED", "The OTP expired. Add the same beneficiary again to request a new code"],
  ["PG_OTP_LIMIT", "The OTP attempt limit was reached"],
  ["OTP_INVALID", "Incorrect beneficiary OTP"],
  ["AMOUNT_OUT_OF_RANGE", "The amount is outside the allowed limits"],
  ["QUOTE_INVALID", "The fee changed. Review a new quote before continuing"],
  ["IDEMPOTENCY_CONFLICT", "Payment details changed"],
]);
const tpin = z
  .string()
  .regex(/^\d{6}$/)
  .optional();
const idempotencyHeaders = z.object({ "idempotency-key": z.uuid() }).passthrough();
const sessionBody = z.discriminatedUnion("method", [
  pgPaymentRequestSchema.options[0].extend({ tpin }),
  pgPaymentRequestSchema.options[1].extend({ tpin }),
]);
const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

async function corePgCall<T>(load: () => Promise<T>): Promise<T> {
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

export function isAllowedRedirect(
  redirectUrl: string | null | undefined,
  requireHttps: boolean,
  origins: readonly string[],
): boolean {
  if (!redirectUrl) return true;
  const url = URL.parse(redirectUrl);
  if (!url) return false;
  if (requireHttps && url.protocol !== "https:") return false;
  return origins.length === 0 || origins.includes(url.origin);
}

export async function registerPgRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      | "getPgConfig"
      | "lookupPgBin"
      | "quotePg"
      | "createPgSession"
      | "listPgPayments"
      | "getPgPayment"
      | "listPgAccounts"
      | "addPgAccount"
      | "verifyPgAccount"
      | "setPgAccountStatus"
    >;
    database: Database;
    redis: Redis;
    config: Config;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin">;
  },
) {
  const { core, database, redis, config, factors } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const sessions = new WeakMap<FastifyRequest, Session>();
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS);
  const session = (r: FastifyRequest) => sessions.get(r)!;
  const agentId = (r: FastifyRequest) => session(r).agentId;
  const audit = (r: FastifyRequest, action: string, target?: string) => ({
    actorId: agentId(r),
    action,
    requestId: r.id,
    target,
  });
  const returnUrl = new URL("/pg/return", config.PORTAL_ORIGIN).href;

  api.addHook("preValidation", async (r, reply) => {
    const { session, profile } = await factors.current(r.cookies[sessionCookie], true);
    if (!profile.entitlements.some((item) => item.enabled && item.serviceCode === "pg"))
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    const { pgBucket, pgLimit } = r.routeOptions.config as { pgBucket?: string; pgLimit?: number };
    if (pgBucket && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        required: profile.required,
      });
    const key = `rl:pg:${pgBucket ?? "read"}:${session.agentId}`;
    const count = Number(
      await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
        1,
        key,
      ),
    );
    if (count > (pgLimit ?? 240)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
    sessions.set(r, session);
  });

  api.get(
    "/config",
    {
      schema: { operationId: "getPgConfig", response: { 200: pgConfigSchema, ...errors } },
    },
    (r) => corePgCall(() => core.getPgConfig(agentId(r), context(r))),
  );

  api.post(
    "/bin",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "lookupPgBin",
        body: pgBinRequestSchema,
        response: { 200: pgCardSchema, ...errors },
      },
    },
    (r) => corePgCall(() => core.lookupPgBin(agentId(r), r.body, context(r))),
  );

  api.post(
    "/quote",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "quotePg",
        body: pgQuoteRequestSchema,
        response: { 200: pgQuoteSchema, ...errors },
      },
    },
    (r) => corePgCall(() => core.quotePg(agentId(r), r.body, context(r))),
  );

  api.get(
    "/payments",
    {
      schema: {
        operationId: "listPgPayments",
        querystring: pgHistoryQuerySchema,
        response: { 200: pgHistorySchema, ...errors },
      },
    },
    (r) => corePgCall(() => core.listPgPayments(agentId(r), r.query, context(r))),
  );

  api.get(
    "/payments/:id",
    {
      schema: {
        operationId: "getPgPayment",
        params: pgIdSchema,
        response: { 200: pgPaymentSchema, ...errors },
      },
    },
    (r) => corePgCall(() => core.getPgPayment(agentId(r), r.params.id, context(r))),
  );

  api.get(
    "/accounts",
    {
      schema: { operationId: "listPgAccounts", response: { 200: pgAccountsSchema, ...errors } },
    },
    (r) => corePgCall(() => core.listPgAccounts(agentId(r), context(r))),
  );

  api.post(
    "/accounts",
    {
      config: { pgBucket: "add-account", pgLimit: 5 },
      bodyLimit: 4096,
      schema: {
        operationId: "addPgAccount",
        body: pgAddAccountSchema,
        response: { 200: pgAccountSchema, ...errors },
      },
    },
    async (r) => {
      const account = await corePgCall(() => core.addPgAccount(agentId(r), r.body, context(r)));
      await database.db.insert(auditLog).values(audit(r, "pg.account.registered", account.id));
      return account;
    },
  );

  api.post(
    "/accounts/:id/verify",
    {
      config: { pgBucket: "otp", pgLimit: 8 },
      bodyLimit: 1024,
      schema: {
        operationId: "verifyPgAccount",
        params: pgIdSchema,
        body: pgVerifyAccountSchema,
        response: { 200: pgAccountSchema, ...errors },
      },
    },
    async (r) => {
      const account = await corePgCall(() =>
        core.verifyPgAccount(agentId(r), r.params.id, r.body, context(r)),
      );
      await database.db.insert(auditLog).values(audit(r, "pg.account.verified", account.id));
      return account;
    },
  );

  api.put(
    "/accounts/:id/status",
    {
      config: { pgBucket: "account-status", pgLimit: 10 },
      bodyLimit: 1024,
      schema: {
        operationId: "setPgAccountStatus",
        params: pgIdSchema,
        headers: idempotencyHeaders,
        body: pgAccountStatusSchema.extend({ tpin }),
        response: { 200: pgAccountSchema, ...errors },
      },
    },
    async (r) => {
      const { status, tpin } = r.body;
      await factors.verifyTpin(
        session(r),
        tpin,
        { requestId: r.id, ip: r.ip },
        r.headers["idempotency-key"],
      );
      const account = await corePgCall(() =>
        core.setPgAccountStatus(agentId(r), r.params.id, { status }, context(r)),
      );
      await database.db.insert(auditLog).values(audit(r, `pg.account.${status}`, account.id));
      return account;
    },
  );

  api.post(
    "/sessions",
    {
      config: { pgBucket: "create", pgLimit: config.MONEY_AGENT_LIMIT },
      bodyLimit: 4096,
      schema: {
        operationId: "createPgSession",
        headers: idempotencyHeaders,
        body: sessionBody,
        response: { 200: pgSessionSchema, 201: pgSessionSchema, ...errors },
      },
    },
    async (r, reply) => {
      const id = agentId(r);
      const key = r.headers["idempotency-key"];
      const { tpin, ...payment } = r.body;
      await factors.verifyTpin(session(r), tpin, { requestId: r.id, ip: r.ip }, key);
      const hash = requestHash(payment);
      const lock = await idem.acquire(id, key);
      if (!lock) {
        reply.header("Retry-After", "1");
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress");
      }
      try {
        const operation = "pg.session.requested";
        const existing = await idem.find(id, key);
        if (
          existing &&
          (existing.operation !== operation ||
            existing.requestHash !== hash ||
            !existing.resourceId)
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
              ...audit(r, operation, clientRef),
              meta: { amount: payment.amount, fee: payment.expectedFee, method: payment.method },
            });
          });
        }
        try {
          const result = await corePgCall(() =>
            core.createPgSession(id, { ...payment, clientRef, returnUrl }, context(r)),
          );
          if (
            !isAllowedRedirect(
              result.session.redirectUrl,
              config.DEPLOY_ENV === "production",
              config.PG_REDIRECT_ORIGINS,
            )
          )
            throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Hosted payment unavailable");
          return await reply.code(existing || result.replayed ? 200 : 201).send(result.session);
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
    },
  );
}
