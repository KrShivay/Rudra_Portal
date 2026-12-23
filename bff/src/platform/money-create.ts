import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { FastifyReply } from "fastify";
import type { Redis } from "ioredis";
import type { ZodType } from "zod";
import { CoreOutcomeUnknownError, CoreProblemError } from "../core/contract/client.js";
import { extractStandaloneReasonCode } from "../modules/bill-collect/reconcile.js";
import {
  standaloneTransactions,
  type StandaloneService,
  type StandaloneStatus,
} from "../modules/bill-collect/reconcile-schema.js";
import type { Config } from "./config.js";
import type { Database } from "./db.js";
import { getRequestGeo } from "./request-geo.js";
import { getRequestIntegrity, getRequestLocationCheck } from "./integrity/request-checks.js";
import { auditLog, moneySubmissions } from "./db-schema.js";
import { ApplicationError, isRedisUnavailable, outcomeUnknown } from "./errors.js";
import { createIdempotencyStore, requestHash } from "./idempotency.js";
import { createKeyring } from "./keyring.js";
import type { RedisEffectLogger } from "./redis-metrics.js";
import { seal, unseal } from "./sealed.js";

export async function callMoneySubmit<T>(submit: () => Promise<T>) {
  try {
    return await submit();
  } catch (error) {
    if (
      error instanceof CoreOutcomeUnknownError ||
      (error instanceof CoreProblemError && error.status >= 500 && error.status !== 503) ||
      isRedisUnavailable(error)
    )
      throw outcomeUnknown("MONEY_SUBMIT_OUTCOME_UNCONFIRMED");
    throw error;
  }
}

export function createMoneySubmitter(
  database: Database,
  redis: Redis,
  config: Config,
  logger: RedisEffectLogger,
) {
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS, logger);
  const keyring = createKeyring(config);

  return async function submitMoney<T>({
    agentId,
    key,
    operation,
    input,
    audit,
    reply,
    schema,
    submit,
    present = (resource) => resource,
    conflictMessage,
    reconcile,
  }: {
    agentId: string;
    key: string;
    operation: string;
    input: unknown;
    audit: (clientRef: string) => typeof auditLog.$inferInsert;
    reply: FastifyReply;
    schema: ZodType<T>;
    submit: (clientRef: string) => Promise<{ resource: T; replayed: boolean }>;
    present?: (resource: T, replayed: boolean) => T;
    conflictMessage: string;
    reconcile?: {
      service: StandaloneService;
      scheduleCheck?: (id: string, attempt: number) => Promise<void>;
    };
  }) {
    const hash = requestHash(input);
    type Record = Awaited<ReturnType<typeof idem.find>>;
    function check(record: Record) {
      if (
        record &&
        (record.operation !== operation || record.requestHash !== hash || !record.resourceId)
      )
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", conflictMessage, {
          reason: "MONEY_REPLAY_REQUEST_MISMATCH",
        });
    }
    function replay(responseEnc: string) {
      const parsed = schema.safeParse(JSON.parse(unseal(keyring, responseEnc)));
      if (!parsed.success) throw outcomeUnknown("MONEY_REPLAY_RESPONSE_INVALID");
      return reply.code(200).send(present(parsed.data, true));
    }

    let token;
    try {
      token = await idem.acquire(agentId, key);
    } catch (error) {
      if (!isRedisUnavailable(error)) throw error;
      const existing = await idem.find(agentId, key);
      check(existing);
      if (existing?.responseEnc) return replay(existing.responseEnc);
      if (existing) throw outcomeUnknown("MONEY_LOCK_UNAVAILABLE_WITH_PRIOR_REQUEST");
      throw error;
    }
    if (!token) {
      // A confirmed response can be replayed while a failed release leaves the lock held.
      const existing = await idem.find(agentId, key);
      check(existing);
      if (existing?.responseEnc) return replay(existing.responseEnc);
      reply.header("Retry-After", "1");
      throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress", {
        reason: "MONEY_IDEMPOTENCY_LOCK_HELD",
      });
    }

    try {
      const existing = await idem.find(agentId, key);
      check(existing);
      if (existing?.responseEnc) return await replay(existing.responseEnc);
      const clientRef = existing?.resourceId ?? randomUUID();
      if (!existing) {
        const at = new Date();
        await database.db.transaction(async (tx) => {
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
          await tx.insert(auditLog).values(audit(clientRef));
          if (reconcile) {
            await tx.insert(standaloneTransactions).values({
              id: clientRef,
              agentId,
              service: reconcile.service,
              idempotencyKey: key,
              status: "unconfirmed",
              deadlineAt: new Date(at.getTime() + config.CORE_CREATE_DEADLINE_SECONDS * 1000),
              integrity: getRequestIntegrity() ?? null,
              locationCheck: getRequestLocationCheck() ?? null,
              createdAt: at,
              updatedAt: at,
              nextCheckAt: new Date(at.getTime() + config.TXN_STATUS_DELAYS_MS[0]!),
            });
          } else {
            await tx.insert(moneySubmissions).values({
              id: clientRef,
              agentId,
              operation,
              geo: getRequestGeo(),
              integrity: getRequestIntegrity() ?? null,
              locationCheck: getRequestLocationCheck() ?? null,
              createdAt: at,
            });
          }
        });
      }
      let result: Awaited<ReturnType<typeof submit>>;
      try {
        result = await submit(clientRef);
      } catch (error) {
        if (!existing && error instanceof ApplicationError && error.status < 500) {
          await idem.delete(agentId, key);
          if (reconcile) {
            const at = new Date();
            await database.db
              .update(standaloneTransactions)
              .set({
                status: "failed",
                reasonCode: error.code,
                completedAt: at,
                updatedAt: at,
                nextCheckAt: null,
              })
              .where(eq(standaloneTransactions.id, clientRef));
          }
        }
        if (error instanceof ApplicationError && error.status === 503) {
          if (existing) throw outcomeUnknown("MONEY_CORE_UNAVAILABLE_WITH_PRIOR_REQUEST");
          if (reconcile) {
            const at = new Date();
            await database.db
              .update(standaloneTransactions)
              .set({
                status: "failed",
                reasonCode: "CORE_UNAVAILABLE",
                completedAt: at,
                updatedAt: at,
                nextCheckAt: null,
              })
              .where(eq(standaloneTransactions.id, clientRef));
          }
          reply.header("Retry-After", "1");
        } else if (
          reconcile?.scheduleCheck &&
          (!(error instanceof ApplicationError) || error.status >= 500)
        ) {
          await reconcile.scheduleCheck(clientRef, 0).catch(() => {});
        }
        throw error;
      }
      const resource = present(result.resource, result.replayed);
      if (reconcile) {
        const outcome = result.resource as {
          id?: string;
          status?: StandaloneStatus;
          reason?: string | { code: string } | null;
          completedAt?: string | null;
        };
        const at = new Date();
        const isPending = outcome.status === "pending";
        await database.db
          .update(standaloneTransactions)
          .set({
            coreId: outcome.id ?? null,
            status: outcome.status ?? "pending",
            reasonCode: extractStandaloneReasonCode(outcome.reason),
            completedAt: outcome.completedAt ? new Date(outcome.completedAt) : null,
            updatedAt: at,
            nextCheckAt: isPending
              ? new Date(at.getTime() + config.TXN_STATUS_DELAYS_MS[0]!)
              : null,
          })
          .where(eq(standaloneTransactions.id, clientRef));
        if (isPending && reconcile.scheduleCheck) {
          await reconcile.scheduleCheck(clientRef, 0).catch(() => {});
        }
      }
      await idem.complete(agentId, key, clientRef, seal(keyring, JSON.stringify(resource)));
      return await reply.code(existing || result.replayed ? 200 : 201).send(resource);
    } finally {
      await idem.release(agentId, key, token);
    }
  };
}
