import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import type { SettlementLimits } from "../../config.js";
import type { CoreClient } from "../../core/contract/client.js";
import { coreOperations } from "../../core/contract/paths.js";
import { settlementAddAccountSchema } from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import { auditLog, entitlements, settlementAccounts } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import { seal, unseal } from "../../platform/sealed.js";
import { sessionCookie, type Session } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";
import {
  dailySettlementUsage,
  readySettlementAccount,
  settlementAccountNotReadyProblem,
  settlementAccountView,
  settlementCoreCall,
  storedSettlementAccounts,
} from "./accounts.js";
import { checkSettlementAmount, settlementQuoteBody, type SettlementQuotes } from "./quotes.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: settlementAccountNotReadyProblem,
  413: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

export async function registerSettlementRoutes(
  app: FastifyInstance,
  deps: {
    core: CoreClient;
    quotes: SettlementQuotes;
    database: Database;
    redis: Redis;
    config: Config;
    limits: SettlementLimits;
    keyring: Parameters<typeof seal>[0] & Parameters<typeof unseal>[0];
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin">;
  },
) {
  const { core, database, redis, keyring, limits } = deps;
  const idem = createIdempotencyStore(database, redis, deps.config.IDEMPOTENCY_LOCK_MS);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const sessions = new WeakMap<FastifyRequest, Session>();
  api.addHook("preValidation", async (request, reply) => {
    const { session } = await deps.factors.current(request.cookies[sessionCookie], true);
    const [row] = await database.db
      .select({ enabled: entitlements.enabled })
      .from(entitlements)
      .where(
        and(eq(entitlements.agentId, session.agentId), eq(entitlements.serviceCode, "settlement")),
      )
      .limit(1);
    if (!row?.enabled)
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    sessions.set(request, session);
    const { bucket, max } = (
      request.routeOptions.config as { limit?: { bucket: string; max: number } }
    ).limit ?? {
      bucket: "general",
      max: 120,
    };
    const key = `rl:settlement:${bucket}:${session.agentId}`;
    const count = Number(
      await redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        60,
      ),
    );
    if (count > max) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
  });

  api.get(
    "/accounts",
    {
      schema: {
        operationId: "listSettlementAccounts",
        response: {
          200: z.object({
            items: z.array(settlementAccountView),
            limits: z.object({
              minPaise: z.number().int().positive(),
              impsMaxPaise: z.number().int().positive(),
              neftMaxPaise: z.number().int().positive(),
              dailyMaxPaise: z.number().int().positive(),
              dailyUsedPaise: z.number().int().nonnegative(),
              maxAccounts: z.literal(3),
            }),
          }),
          ...errors,
        },
      },
    },
    async (r) => {
      const { agentId } = sessions.get(r)!;
      const [{ items }, dailyUsedPaise] = await Promise.all([
        settlementCoreCall(() => core.listSettlementAccounts(agentId, context(r))),
        dailySettlementUsage(database.db, agentId),
      ]);
      const stored = items.length
        ? await storedSettlementAccounts(
            database.db,
            agentId,
            items.map(({ id }) => id),
          )
        : [];
      const numbers = new Map(
        stored.map(({ accountId, accountNumberEnc }) => [
          accountId,
          unseal(keyring, accountNumberEnc),
        ]),
      );
      return {
        items: items.map((item) => ({
          ...item,
          accountNumber: numbers.get(item.id) ?? item.accountMasked,
        })),
        limits: { ...limits, dailyUsedPaise, maxAccounts: 3 as const },
      };
    },
  );

  api.post(
    "/accounts",
    {
      config: { limit: { bucket: "add", max: 10 } },
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "addSettlementAccount",
        body: settlementAddAccountSchema.omit({ agentId: true }),
        response: { 201: settlementAccountView, ...errors },
      },
    },
    async (r, reply) => {
      const { agentId } = sessions.get(r)!;
      const accountNumberEnc = seal(keyring, r.body.accountNumber);
      const account = await settlementCoreCall(() =>
        core.addSettlementAccount({ ...r.body, agentId }, context(r)),
      );
      await database.db
        .insert(settlementAccounts)
        .values({ accountId: account.id, agentId, accountNumberEnc })
        .onConflictDoNothing();
      return reply.code(201).send({ ...account, accountNumber: r.body.accountNumber });
    },
  );

  api.delete(
    "/accounts/:id",
    {
      config: { limit: { bucket: "delete", max: 10 } },
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "deleteSettlementAccount",
        params: coreOperations.deleteSettlementAccount.params,
        headers: z.object({ "idempotency-key": z.uuid() }).passthrough(),
        body: z.strictObject({
          tpin: z
            .string()
            .regex(/^\d{6}$/)
            .optional(),
        }),
        response: { 204: z.null(), ...errors },
      },
    },
    async (r, reply) => {
      const session = sessions.get(r)!;
      const { agentId } = session;
      const key = r.headers["idempotency-key"];
      const { id } = r.params;
      const operation = "settlement.account.deleted";
      await deps.factors.verifyTpin(session, r.body.tpin, { requestId: r.id, ip: r.ip }, key);
      const hash = requestHash({ id });
      const token = await idem.acquire(agentId, key);
      if (!token) {
        reply.header("Retry-After", "1");
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress");
      }
      try {
        const existing = await idem.find(agentId, key);
        if (existing) {
          if (existing.operation !== operation || existing.requestHash !== hash)
            throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict");
        } else {
          await settlementCoreCall(() => core.deleteSettlementAccount(id, agentId, context(r)));
          await database.db.transaction(async (tx) => {
            await idem.insert(tx, {
              agentId,
              key,
              operation,
              requestHash: hash,
              resourceId: id,
              responseStatus: 204,
              expiresAt: new Date(Date.now() + deps.config.IDEMPOTENCY_TTL_SECONDS * 1000),
            });
            await tx.insert(auditLog).values({
              actorId: agentId,
              action: operation,
              requestId: r.id,
              ip: r.ip,
              target: id,
            });
          });
        }
      } finally {
        await idem.release(agentId, key, token);
      }
      return reply.code(204).send(null);
    },
  );

  api.post(
    "/quote",
    {
      config: { limit: { bucket: "quote", max: 30 } },
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "quoteSettlement",
        body: settlementQuoteBody,
        response: { 200: coreOperations.quoteSettlement.responses[200], ...errors },
      },
    },
    async (r) => {
      const { agentId } = sessions.get(r)!;
      if (r.body.kind === "payout") {
        checkSettlementAmount(limits, r.body.amount, r.body.mode);
        await readySettlementAccount(core, agentId, r.body.accountId, context(r));
      }
      const quote = await settlementCoreCall(() =>
        core.quoteSettlement({ ...r.body, agentId }, context(r)),
      );
      await deps.quotes.remember(agentId, r.body, quote);
      return quote;
    },
  );

  const ifsc = coreOperations.lookupDmtIfsc;
  api.get(
    "/ifsc/:ifsc",
    {
      schema: {
        operationId: "lookupSettlementIfsc",
        params: ifsc.params,
        response: { 200: ifsc.responses[200], ...errors },
      },
    },
    (r) => settlementCoreCall(() => core.lookupDmtIfsc(r.params.ifsc, context(r))),
  );
}
