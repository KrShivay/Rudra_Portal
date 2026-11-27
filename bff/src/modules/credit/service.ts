import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, gt, isNull, lt, lte, or, sql } from "drizzle-orm";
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
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import { createKeyring } from "../../platform/keyring.js";
import { redisPrefix } from "../../platform/redis.js";
import { seal } from "../../platform/sealed.js";
import { istDay } from "../auth/factor-repository.js";
import { transactionChannel } from "../transactions/types.js";
import { dayMs, getCredit, listCredits, slipUnattached, type CreditTx } from "./repository.js";
import { createCreditDecisions } from "./decisions.js";
import { createDepositDirectory } from "./deposit-directory.js";
import {
  slipSignatures,
  type CreateCredit,
  type CreditListQuery,
  type CreditView,
} from "./types.js";

type CreateContext = CoreCallContext & { agentId: string; idempotencyKey: string; ip: string };
const invalid = (message: string) => new ApplicationError(422, "VALIDATION_ERROR", message);
const duplicateUtr = () =>
  new ApplicationError(409, "DUPLICATE_UTR", "Reference already used for this account");
const invalidSlip = () => new ApplicationError(422, "INVALID_SLIP", "Slip cannot be attached");
const operation = "credit.create";

export function createCreditService({
  database,
  redis,
  config,
  core,
  warn = () => {},
}: {
  database: Database;
  redis: Redis;
  config: Config;
  core: CoreClient;
  warn?: () => void;
}) {
  const { db } = database;
  const keyring = createKeyring(config);
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS);
  const limits = { minAmount: config.CREDIT_MIN_PAISE, maxAmount: config.CREDIT_MAX_PAISE };

  async function publish(agentId: string, view: CreditView) {
    try {
      await redis.publish(
        transactionChannel(redisPrefix(config), agentId),
        JSON.stringify({ event: "credit", view }),
      );
    } catch {
      warn();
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

  async function replay(record: NonNullable<Awaited<ReturnType<typeof idem.find>>>, hash: string) {
    if (record.operation !== operation || record.requestHash !== hash)
      throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict");
    if (!record.resourceId) throw new Error("Idempotency resource missing");
    return { view: await getCredit(db, record.agentId, record.resourceId), replayed: true };
  }

  async function reserve(input: CreateCredit, context: CreateContext, hash: string) {
    const { agentId, idempotencyKey, ip, requestId } = context;
    try {
      return await db.transaction(async (tx) => {
        const existing = await idem.find(agentId, idempotencyKey, tx);
        if (existing) return { existing };
        const at = new Date();
        if (input.amount < limits.minAmount || input.amount > limits.maxAmount)
          throw invalid("Amount is outside credit request limits");
        if (
          input.depositDate > istDay(at) ||
          input.depositDate < istDay(new Date(at.getTime() - 30 * dayMs))
        )
          throw invalid("Deposit date must be within the last 30 days in IST");

        const [account] = await tx
          .select({ modes: creditAccounts.modes, accountRef: creditAccounts.accountRef })
          .from(creditAccounts)
          .where(and(eq(creditAccounts.id, input.accountId), eq(creditAccounts.active, true)));
        if (!account || !account.modes.includes(input.mode))
          throw invalid("Account or payment mode unavailable");
        if (input.slipId) {
          const [slip] = await tx
            .select({ id: creditSlips.id })
            .from(creditSlips)
            .where(
              and(
                eq(creditSlips.id, input.slipId),
                eq(creditSlips.agentId, agentId),
                slipUnattached(tx),
              ),
            );
          if (!slip) throw invalidSlip();
        }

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
        await tx
          .insert(creditRequests)
          .values({ ...input, id, agentId, createdAt: at, updatedAt: at });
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
      if (constraint === "credit_requests_account_utr_idx") throw duplicateUtr();
      if (
        constraint === "credit_requests_slip_id_unique" ||
        constraint === "credit_requests_slip_id_credit_slips_id_fk"
      )
        throw invalidSlip();
      if (constraint === "idempotency_keys_agent_id_key_pk") {
        const existing = await idem.find(agentId, idempotencyKey);
        if (existing) return { existing };
      }
      throw error;
    }
  }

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
        .values({
          agentId,
          contentType,
          dataEnc: seal(keyring, data.toString("base64")),
          size: data.length,
          sha256: createHash("sha256").update(data).digest("hex"),
        })
        .returning({ id: creditSlips.id });
      return { slipId: slip!.id };
    },
    async create(input: CreateCredit, context: CreateContext) {
      const { agentId, idempotencyKey, requestId, traceparent } = context;
      const coreContext = { requestId, traceparent };
      const hash = requestHash(input);
      const token = await idem.acquire(agentId, idempotencyKey);
      if (!token) {
        const existing = await idem.find(agentId, idempotencyKey);
        if (existing) return replay(existing, hash);
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress");
      }

      try {
        const reserved = await reserve(input, context, hash);
        if (reserved.existing) return await replay(reserved.existing, hash);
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
                  ? { accountRef, mode, utr: input.utr, depositDate }
                  : { accountRef, mode, utr: input.utr, depositDate },
            },
            coreContext,
          ));
        } catch (error) {
          if (error instanceof CoreProblemError && error.status < 500)
            await failUnconfirmed(agentId, id, "CORE_REJECTED");
          else if (
            error instanceof CoreUnavailableError ||
            error instanceof CoreOutcomeUnknownError ||
            (error instanceof CoreProblemError && error.status >= 500)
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
    get: (agentId: string, id: string) => getCredit(db, agentId, id),
    list: (agentId: string, query: CreditListQuery) => listCredits(db, agentId, query),
    applyCoreTransaction,
    ...createCreditDecisions({ db, core, apply, publish }),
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
      await db
        .delete(creditSlips)
        .where(and(lt(creditSlips.createdAt, new Date(at.getTime() - dayMs)), slipUnattached(db)));
    },
  };
}
