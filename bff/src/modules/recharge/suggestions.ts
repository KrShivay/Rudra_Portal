import { and, asc, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { CoreCallContext } from "../../core/contract/client.js";
import type { Database } from "../../platform/db.js";
import { rechargeReceipts, transactions } from "../../platform/db-schema.js";
import type { createKeyring } from "../../platform/keyring.js";
import { SealedIntegrityError, unseal } from "../../platform/sealed.js";
import type { RechargeCatalogue } from "./catalogue.js";

type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;

const timestamp = z.iso.datetime({ offset: false });
const operatorCodePattern = /^[A-Z0-9_]{2,16}$/;
const circleCodePattern = /^[A-Z0-9_]{2,8}$/;
const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
const maxLastCandidates = 20;
const maxPopularAmounts = 3;

export const rechargeSuggestionsQuerySchema = z.object({
  number: z.string().regex(/^[A-Za-z0-9]{6,16}$/),
  operatorCode: z.string().regex(operatorCodePattern).optional(),
  circleCode: z.string().regex(circleCodePattern).optional(),
});

export const rechargeSuggestionsResponseSchema = z.object({
  last: z
    .object({
      amount: z.number().int().positive(),
      operatorCode: z.string(),
      circleCode: z.string().optional(),
      at: timestamp,
    })
    .optional(),
  popular: z.array(
    z.object({
      amount: z.number().int().positive(),
      count: z.number().int().min(2),
    }),
  ),
});

export type RechargeSuggestionsQuery = z.infer<typeof rechargeSuggestionsQuerySchema>;
export type RechargeSuggestionsResponse = z.infer<typeof rechargeSuggestionsResponseSchema>;

export function createRechargeSuggestionsReader(
  database: Database,
  catalogue: RechargeCatalogue,
  keyring: Keyring,
  now: () => number = Date.now,
) {
  async function findOperatorCode(
    kind: string,
    operatorName: string,
    context: CoreCallContext,
  ): Promise<string | undefined> {
    if (kind !== "prepaid" && kind !== "postpaid" && kind !== "dth") return undefined;
    const operators = await catalogue.operators({ kind }, context).catch(() => undefined);
    return operators?.items.find((item) => item.name === operatorName)?.code;
  }

  async function findOperatorName(
    operatorCode: string,
    context: CoreCallContext,
  ): Promise<string | undefined> {
    for (const kind of ["prepaid", "postpaid", "dth"] as const) {
      const operators = await catalogue.operators({ kind }, context).catch(() => undefined);
      const match = operators?.items.find((item) => item.code === operatorCode);
      if (match) return match.name;
    }
    return undefined;
  }

  async function findCircleCode(
    circleName: string,
    context: CoreCallContext,
  ): Promise<string | undefined> {
    const circles = await catalogue.circles(context).catch(() => undefined);
    return circles?.items.find((item) => item.name === circleName)?.code;
  }

  async function findCircleName(
    circleCode: string,
    context: CoreCallContext,
  ): Promise<string | undefined> {
    const circles = await catalogue.circles(context).catch(() => undefined);
    return circles?.items.find((item) => item.code === circleCode)?.name;
  }

  return async (
    agentId: string,
    query: RechargeSuggestionsQuery,
    context: CoreCallContext,
  ): Promise<RechargeSuggestionsResponse> => {
    const last4 = query.number.slice(-4);
    const candidates = await database.db
      .select({
        kind: rechargeReceipts.kind,
        operatorName: rechargeReceipts.operatorName,
        circleName: rechargeReceipts.circleName,
        numberEnc: rechargeReceipts.numberEnc,
        amount: transactions.amount,
        completedAt: transactions.completedAt,
      })
      .from(rechargeReceipts)
      .innerJoin(transactions, eq(transactions.id, rechargeReceipts.transactionId))
      .where(
        and(
          eq(transactions.agentId, agentId),
          eq(transactions.service, "recharge"),
          eq(transactions.state, "success"),
          eq(rechargeReceipts.numberLast4, last4),
        ),
      )
      .orderBy(desc(transactions.completedAt), desc(transactions.createdAt))
      .limit(maxLastCandidates);

    let matched: (typeof candidates)[number] | undefined;
    for (const row of candidates) {
      if (!row.numberEnc || !row.completedAt) continue;
      try {
        if (unseal(keyring, row.numberEnc) === query.number) {
          matched = row;
          break;
        }
      } catch (error) {
        if (error instanceof SealedIntegrityError) continue;
        throw error;
      }
    }

    let last: RechargeSuggestionsResponse["last"];
    if (matched && matched.completedAt) {
      const [operatorCode, circleCode] = await Promise.all([
        findOperatorCode(matched.kind, matched.operatorName, context),
        matched.circleName
          ? findCircleCode(matched.circleName, context)
          : Promise.resolve(undefined),
      ]);
      const resolvedOperator =
        operatorCode ??
        (operatorCodePattern.test(matched.operatorName) ? matched.operatorName : undefined) ??
        query.operatorCode;
      if (resolvedOperator) {
        last = {
          amount: matched.amount,
          operatorCode: resolvedOperator,
          ...(circleCode ? { circleCode } : {}),
          at: matched.completedAt.toISOString(),
        };
      }
    }

    const operatorName = query.operatorCode
      ? await findOperatorName(query.operatorCode, context)
      : matched?.operatorName;
    const circleName = query.circleCode
      ? await findCircleName(query.circleCode, context)
      : (matched?.circleName ?? undefined);

    let popular: RechargeSuggestionsResponse["popular"] = [];
    if (operatorName) {
      const cutoff = new Date(now() - thirtyDaysMs);
      const countExpr = sql<number>`count(*)::int`;
      popular = await database.db
        .select({
          amount: transactions.amount,
          count: countExpr,
        })
        .from(rechargeReceipts)
        .innerJoin(transactions, eq(transactions.id, rechargeReceipts.transactionId))
        .where(
          and(
            eq(transactions.agentId, agentId),
            eq(transactions.service, "recharge"),
            eq(transactions.state, "success"),
            gte(transactions.completedAt, cutoff),
            eq(rechargeReceipts.operatorName, operatorName),
            circleName
              ? eq(rechargeReceipts.circleName, circleName)
              : isNull(rechargeReceipts.circleName),
          ),
        )
        .groupBy(transactions.amount)
        .having(sql`count(*) >= 2`)
        .orderBy(desc(countExpr), asc(transactions.amount))
        .limit(maxPopularAmounts);
    }

    return {
      ...(last ? { last } : {}),
      popular,
    };
  };
}
