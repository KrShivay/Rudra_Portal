import { and, asc, eq, inArray, lte } from "drizzle-orm";
import type { Redis } from "ioredis";
import { CoreProblemError, type CoreClient } from "../../core/contract/client.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { idempotencyKeys } from "../../platform/db-schema.js";
import { createKeyring } from "../../platform/keyring.js";
import { recordRedisSideEffectFailure } from "../../platform/redis-metrics.js";
import { seal } from "../../platform/sealed.js";
import {
  standaloneTransactions,
  type StandaloneService,
  type StandaloneStatus,
  type StandaloneTransactionRow,
} from "./reconcile-schema.js";

export type StandaloneCoreClient = Pick<
  CoreClient,
  | "getCmsPayment"
  | "findCmsPayment"
  | "getLicPayment"
  | "findLicPayment"
  | "getPgPayment"
  | "findPgPayment"
  | "getUpiCollection"
  | "listUpiCollections"
  | "getNetworkTransfer"
  | "findNetworkTransfer"
> &
  Partial<Pick<CoreClient, "getDynamicQr">>;

interface StandaloneResourceOutcome {
  id: string;
  status: StandaloneStatus;
  reason?: string | { code: string } | null;
  completedAt?: string | null;
}

export interface StandaloneReconcileService {
  refresh(
    id: string,
    context: { requestId: string },
  ): Promise<{ changed: boolean; final: boolean } | null>;
  duePending(now: Date, limit: number): Promise<string[]>;
}

const istFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function istDate(date: Date): string {
  return istFormatter.format(date);
}

export function extractStandaloneReasonCode(
  reason: string | { code: string } | null | undefined,
): string | null {
  if (!reason) return null;
  return typeof reason === "string" ? reason : reason.code;
}

export function createStandaloneReconcileService(deps: {
  database: Database;
  redis: Redis;
  config: Config;
  core: StandaloneCoreClient;
  events: { scheduleStandaloneCheck(id: string, attempt: number): Promise<void> };
  logger?: { warn(obj: object, msg: string): void };
  now?: () => Date;
}): StandaloneReconcileService {
  const { database, redis, config, core, events } = deps;
  const warn = (msg: string, obj: object) => (deps.logger ?? { warn: () => {} }).warn(obj, msg);
  const now = deps.now ?? (() => new Date());
  const keyring = createKeyring(config);

  async function findRow(id: string): Promise<StandaloneTransactionRow | null> {
    return (
      (
        await database.db
          .select()
          .from(standaloneTransactions)
          .where(eq(standaloneTransactions.id, id))
          .limit(1)
      )[0] ?? null
    );
  }

  async function updateConditional(
    row: StandaloneTransactionRow,
    changes: Partial<typeof standaloneTransactions.$inferInsert>,
  ): Promise<StandaloneTransactionRow | null> {
    return (
      (
        await database.db
          .update(standaloneTransactions)
          .set(changes)
          .where(
            and(
              eq(standaloneTransactions.id, row.id),
              eq(standaloneTransactions.status, row.status),
              eq(standaloneTransactions.checkAttempts, row.checkAttempts),
            ),
          )
          .returning()
      )[0] ?? null
    );
  }

  async function sealIdempotencyResponse(
    agentId: string,
    key: string,
    clientRef: string,
    resource: unknown,
  ) {
    await database.db
      .update(idempotencyKeys)
      .set({ responseEnc: seal(keyring, JSON.stringify(resource)) })
      .where(
        and(
          eq(idempotencyKeys.agentId, agentId),
          eq(idempotencyKeys.key, key),
          eq(idempotencyKeys.resourceId, clientRef),
        ),
      );
  }

  async function fetchByCoreId(
    service: StandaloneService,
    agentId: string,
    coreId: string,
    context: { requestId: string },
  ): Promise<StandaloneResourceOutcome | null | undefined> {
    try {
      switch (service) {
        case "cms":
          return await core.getCmsPayment(agentId, coreId, context);
        case "insurance":
          return await core.getLicPayment(agentId, coreId, context);
        case "pg":
          return await core.getPgPayment(agentId, coreId, context);
        case "upi":
          try {
            return await core.getUpiCollection(agentId, coreId, context);
          } catch (error) {
            if (!(error instanceof CoreProblemError && error.status === 404) || !core.getDynamicQr)
              throw error;
            return await core.getDynamicQr(agentId, coreId, context);
          }
        case "network":
          return await core.getNetworkTransfer(agentId, coreId, context);
      }
    } catch (error) {
      if (error instanceof CoreProblemError && error.status === 404) return null;
      return undefined;
    }
  }

  async function findUpiByClientRef(
    row: StandaloneTransactionRow,
    context: { requestId: string },
  ): Promise<StandaloneResourceOutcome | null | undefined> {
    const dayMs = 86_400_000;
    const fromDate = new Date(row.createdAt.getTime() - dayMs);
    const maxTo = new Date(fromDate.getTime() + 30 * dayMs);
    const rawTo = new Date(now().getTime() + dayMs);
    const toDate = rawTo.getTime() > maxTo.getTime() ? maxTo : rawTo;
    const from = istDate(fromDate);
    const to = istDate(toDate);

    let cursor: string | undefined;
    try {
      for (let page = 0; page < 10; page++) {
        const result = await core.listUpiCollections(
          row.agentId,
          { from, to, limit: 100, ...(cursor ? { cursor } : {}) },
          context,
        );
        const match = result.items.find(
          (item) => item.clientRef.toLowerCase() === row.id.toLowerCase(),
        );
        if (match) return match;
        if (!result.nextCursor) return null;
        cursor = result.nextCursor;
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  async function findByClientRef(
    row: StandaloneTransactionRow,
    context: { requestId: string },
  ): Promise<StandaloneResourceOutcome | null | undefined> {
    if (row.service === "upi") {
      if (core.getDynamicQr) {
        try {
          return await core.getDynamicQr(row.agentId, row.id, context);
        } catch (error) {
          if (!(error instanceof CoreProblemError && error.status === 404)) return undefined;
        }
      }
      return findUpiByClientRef(row, context);
    }
    try {
      switch (row.service) {
        case "cms":
          return await core.findCmsPayment(row.agentId, row.id, context);
        case "insurance":
          return await core.findLicPayment(row.agentId, row.id, context);
        case "pg":
          return await core.findPgPayment(row.agentId, row.id, context);
        case "network":
          return await core.findNetworkTransfer(row.agentId, row.id, context);
      }
    } catch {
      return undefined;
    }
  }

  async function scheduleNext(row: StandaloneTransactionRow) {
    const attempt = row.checkAttempts + 1;
    const delay =
      config.TXN_STATUS_DELAYS_MS[Math.min(attempt, config.TXN_STATUS_DELAYS_MS.length - 1)]!;
    const at = now();
    const updated = await updateConditional(row, {
      checkAttempts: attempt,
      nextCheckAt: new Date(at.getTime() + delay),
      updatedAt: at,
    });
    if (updated) {
      try {
        await events.scheduleStandaloneCheck(row.id, attempt);
      } catch {
        // The periodic sweep finds due rows using nextCheckAt in Postgres.
        recordRedisSideEffectFailure(redis, "transaction_schedule", deps.logger);
      }
    }
    return updated;
  }

  return {
    async refresh(id, context) {
      let row = await findRow(id);
      if (!row) return null;
      if (row.status !== "pending" && row.status !== "unconfirmed") {
        return { changed: false, final: true };
      }

      const at = now();
      if (at.getTime() - row.createdAt.getTime() > config.TXN_STATUS_MAX_AGE_SECONDS * 1000) {
        warn("Standalone transaction needs manual reconciliation", {
          service: row.service,
          id: `...${id.slice(-4)}`,
        });
        await updateConditional(row, { nextCheckAt: null, updatedAt: at });
        return { changed: false, final: true };
      }

      if (row.status === "unconfirmed") {
        const found = await findByClientRef(row, context);
        if (found) {
          const isFinal = found.status !== "pending";
          const updated = await updateConditional(row, {
            coreId: found.id,
            status: found.status,
            reasonCode: extractStandaloneReasonCode(found.reason),
            completedAt: found.completedAt ? new Date(found.completedAt) : null,
            updatedAt: at,
            ...(isFinal ? { nextCheckAt: null } : {}),
          });
          if (updated) {
            await sealIdempotencyResponse(row.agentId, row.idempotencyKey, row.id, found);
            row = updated;
          } else {
            row = (await findRow(id)) ?? row;
          }
          if (isFinal) return { changed: Boolean(updated), final: true };
        } else if (found === null && at.getTime() > row.deadlineAt.getTime() + 30_000) {
          const updated = await updateConditional(row, {
            status: "failed",
            reasonCode: "DEADLINE_EXCEEDED",
            completedAt: at,
            updatedAt: at,
            nextCheckAt: null,
          });
          return { changed: Boolean(updated), final: true };
        }
      } else if (row.coreId) {
        const found = await fetchByCoreId(row.service, row.agentId, row.coreId, context);
        if (found) {
          const isFinal = found.status !== "pending";
          if (isFinal) {
            const updated = await updateConditional(row, {
              status: found.status,
              reasonCode: extractStandaloneReasonCode(found.reason),
              completedAt: found.completedAt ? new Date(found.completedAt) : null,
              updatedAt: at,
              nextCheckAt: null,
            });
            if (updated) {
              await sealIdempotencyResponse(row.agentId, row.idempotencyKey, row.id, found);
            }
            return { changed: Boolean(updated), final: true };
          }
        } else if (found === null && at.getTime() > row.deadlineAt.getTime() + 30_000) {
          const updated = await updateConditional(row, {
            status: "failed",
            reasonCode: "DEADLINE_EXCEEDED",
            completedAt: at,
            updatedAt: at,
            nextCheckAt: null,
          });
          return { changed: Boolean(updated), final: true };
        }
      }

      if (row.status === "pending" || row.status === "unconfirmed") {
        await scheduleNext(row);
      }
      return { changed: false, final: false };
    },

    async duePending(at, limit) {
      return (
        await database.db
          .select({ id: standaloneTransactions.id })
          .from(standaloneTransactions)
          .where(
            and(
              inArray(standaloneTransactions.status, ["unconfirmed", "pending"]),
              lte(standaloneTransactions.nextCheckAt, at),
            ),
          )
          .orderBy(asc(standaloneTransactions.nextCheckAt))
          .limit(limit)
      ).map((row) => row.id);
    },
  };
}
