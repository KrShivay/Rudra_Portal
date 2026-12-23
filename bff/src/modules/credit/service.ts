import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { Redis } from "ioredis";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
import type { Transaction } from "../../core/contract/schemas.js";
import { CORE_CREATE_DEADLINE_MAX_SECONDS, type Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import {
  agentCredentials,
  auditLog,
  creditAccounts,
  creditRequests,
  creditSlips,
  moneySubmissions,
} from "../../platform/db-schema.js";
import { ApplicationError, isRedisUnavailable } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import {
  getRequestIntegrity,
  getRequestLocationCheck,
} from "../../platform/integrity/request-checks.js";
import { createKeyring } from "../../platform/keyring.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import { redisPrefix } from "../../platform/redis.js";
import {
  recordRedisSideEffectFailure,
  type RedisEffectLogger,
} from "../../platform/redis-metrics.js";
import { getRequestGeo } from "../../platform/request-geo.js";
import { istDay } from "../auth/factor-repository.js";
import { transactionChannel } from "../transactions/types.js";
import {
  dayMs,
  duplicateUtr,
  ensureCreditSlip,
  ensureCreditUtr,
  getCredit,
  invalidSlip,
  listCredits,
  slipUnattached,
  type CreditTx,
} from "./repository.js";
import { sealedSlip } from "./slip-upload.js";
import { createCreditEdits } from "./edits.js";
import { createCreditDecisions } from "./decisions.js";
import { createDepositDirectory } from "./deposit-directory.js";
import {
  slipSignatures,
  type CreateCredit,
  type CreditListQuery,
  type CreditView,
} from "./types.js";

type CreateContext = CoreCallContext & {
  agentId: string;
  idempotencyKey: string;
  ip: string;
  wallet?: "pg";
};
const invalid = (reason: string, field: string, key: FieldMessage, message: string) =>
  new ApplicationError(422, "VALIDATION_ERROR", message, { reason, fieldErrors: { [field]: key } });
const creditOperation = (wallet?: "pg") => (wallet === "pg" ? "pg.credit.create" : "credit.create");

export function createCreditService({
  database,
  redis,
  config,
  core,
  logger,
}: {
  database: Database;
  redis: Redis;
  config: Config;
  core: CoreClient;
  logger?: RedisEffectLogger;
}) {
  const { db } = database;
  const keyring = createKeyring(config);
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS, logger);
  const limits = {
    minAmount: config.CREDIT_MIN_PAISE,
    maxAmount: config.CREDIT_MAX_PAISE,
    depositDateWindowDays: config.CREDIT_DEPOSIT_DATE_WINDOW_DAYS,
  };

  function checkDate(date: string, at: Date) {
    const days = limits.depositDateWindowDays;
    if (date > istDay(at) || date < istDay(new Date(at.getTime() - days * dayMs)))
      throw invalid(
        "CREDIT_DEPOSIT_DATE_OUTSIDE_WINDOW",
        "depositDate",
        { key: "FIELD_CREDIT_DATE", params: { days } },
        "Deposit date is outside the current window",
      );
  }

  async function publish(agentId: string, view: CreditView) {
    try {
      await redis.publish(
        transactionChannel(redisPrefix(config), agentId),
        JSON.stringify({ event: "credit", view }),
      );
    } catch {
      recordRedisSideEffectFailure(redis, "credit_publish", logger);
    }
  }

  async function apply(tx: CreditTx, result: Transaction) {
    if (result.service !== "credit" || result.state === "reversed") return null;
    const pending = result.state === "pending";
    const [updated] = await tx
      .update(creditRequests)
      .set({
        coreId: result.id,
        state: result.state,
        reasonCode: result.reason?.code ?? null,
        updatedAt: sql`greatest(${creditRequests.updatedAt}, ${result.updatedAt}::timestamptz)`,
        decidedAt: result.completedAt ? new Date(result.completedAt) : null,
      })
      .where(
        and(
          eq(creditRequests.id, result.clientRef),
          eq(creditRequests.agentId, result.agentId),
          eq(creditRequests.state, "pending"),
          pending
            ? isNull(creditRequests.coreId)
            : or(isNull(creditRequests.coreId), eq(creditRequests.coreId, result.id)),
        ),
      )
      .returning({ id: creditRequests.id });
    return updated ? getCredit(tx, result.agentId, updated.id) : null;
  }

  async function applyCoreTransaction(result: Transaction) {
    const view = await db.transaction((tx) => apply(tx, result));
    if (view) await publish(result.agentId, view);
  }

  const unknown = and(eq(creditRequests.state, "pending"), isNull(creditRequests.coreId))!;
  async function failUnconfirmed(agentId: string, id: string, reasonCode: string) {
    const at = new Date();
    const [row] = await db
      .update(creditRequests)
      .set({
        state: "failed",
        reasonCode,
        decidedAt: at,
        updatedAt: at,
      })
      .where(and(eq(creditRequests.id, id), eq(creditRequests.agentId, agentId), unknown))
      .returning({ id: creditRequests.id });
    if (row) await publish(agentId, await getCredit(db, agentId, id));
  }

  async function findInCore(id: string, context: CoreCallContext) {
    try {
      return await core.findTransaction(id, context);
    } catch (error) {
      if (
        error instanceof CoreUnavailableError ||
        error instanceof CoreOutcomeUnknownError ||
        (error instanceof CoreProblemError && error.status >= 500)
      )
        return undefined;
      throw error;
    }
  }

  async function replay(
    record: NonNullable<Awaited<ReturnType<typeof idem.find>>>,
    hash: string,
    wallet?: "pg",
  ) {
    if (record.operation !== creditOperation(wallet) || record.requestHash !== hash)
      throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict", {
        reason: "CREDIT_REQUEST_REPLAY_MISMATCH",
      });
    if (!record.resourceId) throw new Error("Idempotency resource missing");
    return { view: await getCredit(db, record.agentId, record.resourceId), replayed: true };
  }

  async function reserve(input: CreateCredit, context: CreateContext, hash: string) {
    const { agentId, idempotencyKey, ip, requestId, wallet } = context;
    const operation = creditOperation(wallet);
    try {
      return await db.transaction(async (tx) => {
        const existing = await idem.find(agentId, idempotencyKey, tx);
        if (existing) return { existing };
        const at = new Date();
        if (input.amount < limits.minAmount || input.amount > limits.maxAmount)
          throw invalid(
            "CREDIT_SUBMISSION_AMOUNT_OUTSIDE_LIMITS",
            "amount",
            "FIELD_CREDIT_AMOUNT",
            "Amount is outside credit request limits",
          );
        checkDate(input.depositDate, at);

        const [account] = await tx
          .select({ modes: creditAccounts.modes, accountRef: creditAccounts.accountRef })
          .from(creditAccounts)
          .where(and(eq(creditAccounts.id, input.accountId), eq(creditAccounts.active, true)));
        if (!account || !account.modes.includes(input.mode)) {
          if (wallet && account)
            throw invalid(
              "CREDIT_PG_DEPOSIT_MODE_UNAVAILABLE",
              "mode",
              "FIELD_PG_CREDIT_MODE",
              "Payment mode unavailable",
            );
          throw invalid(
            "CREDIT_DEPOSIT_ACCOUNT_OR_MODE_UNAVAILABLE",
            "accountId",
            "FIELD_CREDIT_ACCOUNT",
            "Account or payment mode unavailable",
          );
        }
        await ensureCreditSlip(tx, agentId, input.slipId, undefined, wallet);
        if (input.utr) await ensureCreditUtr(tx, input.accountId, input.utr);

        const id = randomUUID();
        await idem.insert(tx, {
          agentId,
          key: idempotencyKey,
          operation,
          requestHash: hash,
          resourceId: id,
          responseStatus: 201,
          createdAt: at,
          expiresAt: new Date(at.getTime() + config.IDEMPOTENCY_TTL_SECONDS * 1000),
        });
        await tx.insert(creditRequests).values({
          ...input,
          branch: input.branchName,
          ...(wallet && { wallet }),
          id,
          agentId,
          createdAt: at,
          updatedAt: at,
        });
        const integrity = getRequestIntegrity();
        const locationCheck = getRequestLocationCheck();
        await tx.insert(moneySubmissions).values({
          id,
          agentId,
          operation,
          geo: getRequestGeo(),
          integrity: integrity ?? null,
          locationCheck: locationCheck ?? null,
          createdAt: at,
        });
        await tx.insert(auditLog).values({
          actorId: agentId,
          action: operation,
          target: id,
          requestId,
          ip,
          meta: {
            accountId: input.accountId,
            mode: input.mode,
            amount: input.amount,
            utrLast4: input.utr?.slice(-4) ?? null,
          },
        });
        return { id, accountRef: account.accountRef, at };
      });
    } catch (error) {
      const constraint = (error as { cause?: { constraint_name?: string } } | null)?.cause
        ?.constraint_name;
      if (constraint === "credit_requests_account_utr_idx")
        throw duplicateUtr("CREDIT_DEPOSIT_UTR_CONSTRAINT_REJECTED");
      if (
        constraint === "credit_requests_slip_id_unique" ||
        constraint === "credit_requests_slip_id_credit_slips_id_fk"
      )
        throw invalidSlip("CREDIT_SLIP_CONSTRAINT_REJECTED");
      if (constraint === "idempotency_keys_agent_id_key_pk") {
        const existing = await idem.find(agentId, idempotencyKey);
        if (existing) return { existing };
      }
      throw error;
    }
  }

  const edits = createCreditEdits({ db, core, config, idem, checkDate, publish });
  const decisions = createCreditDecisions({ db, core, apply, publish });
  return {
    ...createDepositDirectory(db),
    async isPasswordLocked(agentId: string) {
      const [locked] = await db
        .select({ id: agentCredentials.agentId })
        .from(agentCredentials)
        .where(
          and(eq(agentCredentials.agentId, agentId), gt(agentCredentials.lockedUntil, new Date())),
        );
      return !!locked;
    },
    async accounts() {
      const { id, bankName, accountLast4, ifsc, modes, active } = creditAccounts;
      const accounts = await db
        .select({ id, bankName, accountLast4, ifsc, modes })
        .from(creditAccounts)
        .where(eq(active, true))
        .orderBy(asc(bankName), asc(id));
      return { accounts, limits };
    },
    async uploadSlip(agentId: string, contentType: keyof typeof slipSignatures, data: Buffer) {
      const [slip] = await db
        .insert(creditSlips)
        .values({ agentId, ...sealedSlip(keyring, contentType, data) })
        .returning({ id: creditSlips.id });
      return { slipId: slip!.id };
    },
    async create(input: CreateCredit, context: CreateContext) {
      const { agentId, idempotencyKey, requestId, traceparent, wallet } = context;
      const coreContext = { requestId, traceparent };
      const hash = requestHash(input);
      let token;
      try {
        token = await idem.acquire(agentId, idempotencyKey);
      } catch (error) {
        if (isRedisUnavailable(error)) {
          const existing = await idem.find(agentId, idempotencyKey);
          if (existing) return replay(existing, hash, wallet);
        }
        throw error;
      }
      if (!token) {
        const existing = await idem.find(agentId, idempotencyKey);
        if (existing) return replay(existing, hash, wallet);
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress", {
          reason: "CREDIT_REQUEST_IDEMPOTENCY_LOCK_HELD",
        });
      }

      try {
        const reserved = await reserve(input, context, hash);
        if (reserved.existing) return await replay(reserved.existing, hash, wallet);
        const { id, accountRef, at } = reserved;
        const { mode, depositDate } = input;
        const deadline = new Date(
          at.getTime() + config.CORE_CREATE_DEADLINE_SECONDS * 1000,
        ).toISOString();
        let result: Transaction | null | undefined;
        try {
          ({ transaction: result } = await core.createTransaction(
            {
              clientRef: id,
              agentId,
              service: "credit",
              amount: input.amount,
              deadline,
              details:
                mode === "cash"
                  ? { accountRef, mode, utr: input.utr, depositDate, ...(wallet && { wallet }) }
                  : { accountRef, mode, utr: input.utr, depositDate, ...(wallet && { wallet }) },
            },
            coreContext,
          ));
        } catch (error) {
          if (error instanceof CoreProblemError && error.status < 500)
            await failUnconfirmed(agentId, id, "CORE_REJECTED");
          else if (
            error instanceof CoreUnavailableError ||
            error instanceof CoreOutcomeUnknownError ||
            (error instanceof CoreProblemError && error.status >= 500) ||
            isRedisUnavailable(error)
          )
            result = await findInCore(id, coreContext);
          else throw error;
        }
        if (result?.clientRef === id && result.agentId === agentId)
          await applyCoreTransaction(result);
        return { view: await getCredit(db, agentId, id), replayed: false };
      } finally {
        await idem.release(agentId, idempotencyKey, token);
      }
    },
    get: (agentId: string, id: string, wallet: "main" | "pg" = "main") =>
      getCredit(db, agentId, id, wallet),
    list: (agentId: string, query: CreditListQuery) => listCredits(db, agentId, query),
    applyCoreTransaction,
    async edit(...args: Parameters<typeof edits.edit>) {
      await getCredit(db, args[2].agentId, args[0], "main");
      return edits.edit(...args);
    },
    async cancel(...args: Parameters<typeof decisions.cancel>) {
      await getCredit(db, args[0], args[1], "main");
      return decisions.cancel(...args);
    },
    async processDecisions(requestId: string) {
      await edits.processEdits(requestId);
      await decisions.processDecisions(requestId);
    },
    async reconcileUnconfirmed(requestId: string) {
      const at = new Date();
      // Cover the original Core deadline even if a deployment changed the configured value.
      const cutoff = new Date(at.getTime() - (CORE_CREATE_DEADLINE_MAX_SECONDS + 30) * 1000);
      const rows = await db
        .select({ id: creditRequests.id, agentId: creditRequests.agentId })
        .from(creditRequests)
        .where(
          and(
            unknown,
            lte(creditRequests.createdAt, cutoff),
            lte(creditRequests.updatedAt, new Date(at.getTime() - 30_000)),
          ),
        )
        .orderBy(asc(creditRequests.updatedAt))
        .limit(5);
      for (const { id, agentId } of rows) {
        const result = await findInCore(id, { requestId });
        if (result?.clientRef === id && result.agentId === agentId)
          await applyCoreTransaction(result);
        else if (result === null) await failUnconfirmed(agentId, id, "DEADLINE_EXCEEDED");
        else
          await db
            .update(creditRequests)
            .set({ updatedAt: at })
            .where(and(eq(creditRequests.id, id), unknown));
      }
    },
    async purgeSlips(at = new Date()) {
      await db.transaction(async (tx) => {
        const rows = await tx
          .select({ id: creditSlips.id })
          .from(creditSlips)
          .where(
            and(
              isNull(creditSlips.expiredAt),
              lt(creditSlips.createdAt, new Date(at.getTime() - dayMs)),
              slipUnattached(tx),
            ),
          )
          .limit(500)
          .for("update", { skipLocked: true });
        if (rows.length)
          await tx
            .update(creditSlips)
            .set({ expiredAt: at })
            .where(
              inArray(
                creditSlips.id,
                rows.map(({ id }) => id),
              ),
            );
      });
    },
  };
}
