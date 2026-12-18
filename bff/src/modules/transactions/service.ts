import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  canTransition,
  isFinal,
  type Transaction,
  type TransactionState,
} from "../../core/contract/schemas.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog, transactions } from "../../platform/db-schema.js";
import { ApplicationError, isRedisUnavailable } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import { recordRedisSideEffectFailure } from "../../platform/redis-metrics.js";
import type { AuditWriter } from "../auth/service.js";
import type { withSettlementReceipts } from "../settlement/receipts.js";
import { createTransactionRepository, transactionView, type TransactionRow } from "./repository.js";
import { moneyParitySchema, type TransactionEvents, type TransactionService } from "./types.js";

export class TransactionUnavailableError extends ApplicationError {
  constructor(public readonly retryAfterSeconds?: number) {
    super(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
      reason: "CORE_TRANSACTION_CREATE_UNAVAILABLE",
    });
  }
}

function aepsRejection(code: string) {
  switch (code) {
    case "AMOUNT_OUT_OF_RANGE":
      return new ApplicationError(422, "AMOUNT_OUT_OF_RANGE", code, {
        reason: "TRANSACTIONS_CORE_AMOUNT_OUTSIDE_LIMITS",
        fieldErrors: { amount: "FIELD_PG_AMOUNT_RANGE" },
      });
    case "AEPS_INTENT_REQUIRED":
      return new ApplicationError(422, "AEPS_INTENT_REQUIRED", code, {
        reason: "TRANSACTIONS_CORE_AEPS_INTENT_REQUIRED",
        fieldErrors: { "details.intentId": "FIELD_OTP_CHALLENGE" },
      });
    case "AEPS_OTP_REQUIRED":
      return new ApplicationError(422, "AEPS_OTP_REQUIRED", code, {
        reason: "TRANSACTIONS_CORE_AEPS_OTP_REQUIRED",
      });
    case "AEPS_AGENT_CAPTURE_REQUIRED":
      return new ApplicationError(422, "AEPS_AGENT_CAPTURE_REQUIRED", code, {
        reason: "TRANSACTIONS_CORE_AEPS_AGENT_CAPTURE_REQUIRED",
      });
    case "AEPS_EKYC_REQUIRED":
      return new ApplicationError(422, "AEPS_EKYC_REQUIRED", code, {
        reason: "TRANSACTIONS_CORE_AEPS_EKYC_REQUIRED",
      });
    default:
      return undefined;
  }
}

export function createTransactionService(deps: {
  database: Database;
  redis: Redis;
  config: Config;
  core: CoreClient &
    Partial<Pick<ReturnType<typeof withSettlementReceipts>, "prepareSettlementReceipt">>;
  events: TransactionEvents;
  audit: AuditWriter;
  logger?: { warn(obj: object, msg: string): void };
  now?: () => Date;
}): TransactionService {
  const { database, redis, config, core, events } = deps;
  const warn = (msg: string, obj: object) => (deps.logger ?? { warn: () => {} }).warn(obj, msg);
  const now = deps.now ?? (() => new Date());
  const repo = createTransactionRepository(database);
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS, deps.logger);
  const operation = "transaction.create";
  async function publish(agentId: string, view: ReturnType<typeof transactionView>) {
    try {
      await events.changed(agentId, view);
    } catch {
      recordRedisSideEffectFailure(redis, "transaction_publish", deps.logger);
    }
  }
  async function replay(record: NonNullable<Awaited<ReturnType<typeof idem.find>>>, hash: string) {
    if (record.operation !== operation || record.requestHash !== hash)
      throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict", {
        reason: "TRANSACTION_REQUEST_REPLAY_MISMATCH",
      });
    const row = record.resourceId && (await repo.find(record.resourceId));
    if (!row) throw new Error("Idempotency resource missing");
    if (row.service === "aeps" && row.reasonCode) {
      const rejection = aepsRejection(row.reasonCode);
      if (rejection) throw rejection;
    }
    return { transaction: transactionView(row), replayed: true };
  }
  async function applyCoreTransaction(t: Transaction) {
    let row = await repo.find(t.clientRef);
    while (row) {
      if (row.agentId !== t.agentId) {
        warn("Core transaction agent mismatch", {
          transaction: `...${t.clientRef.slice(-4)}`,
        });
        return null;
      }
      const state = row.state as TransactionState;
      if (state !== t.state && !canTransition(state, t.state))
        return { view: transactionView(row), changed: false };
      if (row.moneyParity && Date.parse(t.updatedAt) < row.updatedAt.getTime())
        return { view: transactionView(row), changed: false };
      const parity = moneyParitySchema.safeParse({
        dmtChunks: t.service === "bc" ? t.result?.chunks : undefined,
        handoff: t.service === "aeps" ? t.handoff : undefined,
      });
      const moneyParity = parity.data?.dmtChunks || parity.data?.handoff ? parity.data : undefined;
      const updated = await repo.update(row, {
        ...(moneyParity && { moneyParity }),
        state: t.state,
        coreId: t.id,
        reasonCode: t.reason?.code ?? row.reasonCode,
        partnerRef: t.partnerRef ?? row.partnerRef,
        updatedAt: new Date(Math.max(row.updatedAt.getTime(), Date.parse(t.updatedAt))),
        completedAt: t.completedAt ? new Date(t.completedAt) : row.completedAt,
        reversedAt: t.reversedAt ? new Date(t.reversedAt) : row.reversedAt,
        ...(t.state !== "pending" ? { nextCheckAt: null } : {}),
      });
      if (!updated) {
        row = await repo.find(t.clientRef);
        continue;
      }
      const changed =
        state !== updated.state ||
        row.coreId !== updated.coreId ||
        row.partnerRef !== updated.partnerRef ||
        row.reasonCode !== updated.reasonCode ||
        (moneyParity !== undefined &&
          JSON.stringify(row.moneyParity) !== JSON.stringify(updated.moneyParity)) ||
        row.completedAt?.getTime() !== updated.completedAt?.getTime() ||
        row.reversedAt?.getTime() !== updated.reversedAt?.getTime();
      const view = transactionView(updated);
      if (changed) await publish(updated.agentId, view);
      return { view, changed };
    }
    return null;
  }
  async function schedule(row: TransactionRow, attempt: number) {
    const delay =
      config.TXN_STATUS_DELAYS_MS[Math.min(attempt, config.TXN_STATUS_DELAYS_MS.length - 1)]!;
    const updated = await repo.update(row, {
      checkAttempts: attempt,
      nextCheckAt: new Date(now().getTime() + delay),
    });
    if (updated) {
      try {
        await events.scheduleCheck(row.id, attempt);
      } catch {
        // The periodic sweep finds due rows using nextCheckAt in Postgres.
        recordRedisSideEffectFailure(redis, "transaction_schedule", deps.logger);
      }
    }
    return updated;
  }
  async function fail(row: TransactionRow, reasonCode: string) {
    const updated = await repo.update(row, {
      state: "failed",
      reasonCode,
      updatedAt: now(),
      completedAt: now(),
      nextCheckAt: null,
    });
    if (updated) await publish(updated.agentId, transactionView(updated));
    return updated ?? (await repo.find(row.id));
  }
  return {
    async create(input) {
      const hash = requestHash({
        service: input.service,
        amount: input.amount,
        details: input.details,
      });
      let token;
      try {
        token = await idem.acquire(input.agentId, input.idempotencyKey);
      } catch (error) {
        if (isRedisUnavailable(error)) {
          const record = await idem.find(input.agentId, input.idempotencyKey);
          if (record) return replay(record, hash);
        }
        throw error;
      }
      if (!token) {
        const record = await idem.find(input.agentId, input.idempotencyKey);
        if (record) return replay(record, hash);
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress", {
          reason: "TRANSACTION_REQUEST_IDEMPOTENCY_LOCK_HELD",
        });
      }
      try {
        const reserved = await database.db.transaction(async (tx) => {
          const existing = await idem.find(input.agentId, input.idempotencyKey, tx);
          if (existing) return { existing };
          const writeSettlementReceipt =
            input.service === "settlement"
              ? await core.prepareSettlementReceipt?.(tx, input)
              : undefined;
          const at = now();
          const id = randomUUID();
          const deadlineAt = new Date(at.getTime() + config.CORE_CREATE_DEADLINE_SECONDS * 1000);
          const [row] = await tx
            .insert(transactions)
            .values({
              id,
              agentId: input.agentId,
              service: input.service,
              amount: input.amount,
              state: "pending",
              deadlineAt,
              createdAt: at,
              updatedAt: at,
              nextCheckAt: new Date(at.getTime() + config.TXN_STATUS_DELAYS_MS[0]!),
            })
            .returning();
          if (writeSettlementReceipt) await writeSettlementReceipt(id);
          await idem.insert(tx, {
            agentId: input.agentId,
            key: input.idempotencyKey,
            operation,
            requestHash: hash,
            resourceId: id,
            responseStatus: 201,
            createdAt: at,
            expiresAt: new Date(at.getTime() + config.IDEMPOTENCY_TTL_SECONDS * 1000),
          });
          await tx.insert(auditLog).values({
            actorId: input.agentId,
            action: operation,
            ip: input.ip,
            requestId: input.requestId,
            meta: { transactionId: id, service: input.service, amount: input.amount },
          });
          return { row: row! };
        });
        // `return await`: the finally block awaits Redis I/O, and an un-awaited rejected promise
        // would be reported as an unhandled rejection (process exit) during that wait.
        if (reserved.existing) return await replay(reserved.existing, hash);
        let row = reserved.row!;
        try {
          const result = await core.createTransaction(
            {
              clientRef: row.id,
              agentId: input.agentId,
              service: input.service,
              amount: input.amount,
              deadline: row.deadlineAt.toISOString(),
              details: input.details,
            },
            {
              requestId: input.requestId,
              ...(input.traceparent ? { traceparent: input.traceparent } : {}),
            },
          );
          await applyCoreTransaction(result.transaction);
          row = (await repo.find(row.id))!;
        } catch (error) {
          if (
            error instanceof CoreUnavailableError ||
            (error instanceof CoreProblemError && error.status === 503)
          ) {
            await fail(row, "CORE_UNAVAILABLE");
            await idem.delete(input.agentId, input.idempotencyKey);
            throw new TransactionUnavailableError(error.retryAfterSeconds);
          }
          if (error instanceof CoreProblemError && error.status >= 400 && error.status < 500) {
            const rejection = input.service === "aeps" ? aepsRejection(error.code) : undefined;
            row = (await fail(row, rejection ? error.code : "CORE_REJECTED"))!;
            if (rejection) throw rejection;
          } else if (isRedisUnavailable(error))
            recordRedisSideEffectFailure(redis, "receipt_prepare", deps.logger);
          else if (
            !(error instanceof CoreOutcomeUnknownError) &&
            !(error instanceof CoreProblemError && error.status >= 500)
          )
            throw error;
        }
        if (row.state === "pending") row = (await schedule(row, 0)) ?? (await repo.find(row.id))!;
        return { transaction: transactionView(row), replayed: false };
      } finally {
        await idem.release(input.agentId, input.idempotencyKey, token);
      }
    },
    async get(agentId, id) {
      const row = await repo.find(id);
      return row?.agentId === agentId ? transactionView(row) : null;
    },
    applyCoreTransaction,
    async refresh(id, context) {
      let row = await repo.find(id);
      if (!row) return null;
      if (row.state !== "pending")
        return {
          view: transactionView(row),
          changed: false,
          final: isFinal(row.state as TransactionState) || row.state === "success",
        };
      if (now().getTime() - row.createdAt.getTime() > config.TXN_STATUS_MAX_AGE_SECONDS * 1000) {
        warn("Transaction needs manual reconciliation", {
          transaction: `...${id.slice(-4)}`,
        });
        row = (await repo.update(row, { nextCheckAt: null })) ?? (await repo.find(id))!;
        return { view: transactionView(row), changed: false, final: true };
      }
      let found: Transaction | null | undefined;
      try {
        found = await core.findTransaction(id, context);
      } catch {
        found = undefined;
      }
      let changed = false;
      if (found) {
        const applied = await applyCoreTransaction(found);
        changed = applied?.changed ?? false;
        row = (await repo.find(id))!;
      } else if (found === null && now().getTime() > row.deadlineAt.getTime() + 30_000) {
        const failed = await fail(row, "DEADLINE_EXCEEDED");
        changed = failed?.state === "failed";
        row = failed!;
      }
      if (row.state === "pending")
        row = (await schedule(row, row.checkAttempts + 1)) ?? (await repo.find(id))!;
      return { view: transactionView(row), changed, final: row.state !== "pending" };
    },
    duePending: (at, limit) => repo.due(at, limit),
    readFeedCursor: () => repo.readCursor(),
    writeFeedCursor: (cursor) => repo.writeCursor(cursor, now()),
    purgeExpiredIdempotency: (at) => idem.purgeExpired(at),
  };
}
