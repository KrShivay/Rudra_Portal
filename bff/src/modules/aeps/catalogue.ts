import { and, desc, eq, inArray, isNotNull, max } from "drizzle-orm";
import type { Redis } from "ioredis";
import type { CoreCallContext, CoreClient } from "../../core/contract/client.js";
import { aepsBanksSchema } from "../../core/contract/schemas.js";
import { createCatalogueCache } from "../../platform/catalogue-cache.js";
import type { Database } from "../../platform/db.js";
import { aepsReceipts, transactions } from "../../platform/db-schema.js";

export function createAepsCatalogue(redis: Redis, core: CoreClient, database: Database) {
  const cached = createCatalogueCache(redis, "aeps");
  const banks = (context: CoreCallContext) =>
    cached("banks", aepsBanksSchema, 24 * 3600, () => core.listAepsBanks(context));

  return {
    banks,
    async forAgent(agentId: string, context: CoreCallContext) {
      const { items } = await banks(context);
      if (!items.length) return { items, recent: [] };
      const byIin = new Map(items.map((bank) => [bank.iin, bank]));
      const rows = await database.db
        .select({ iin: aepsReceipts.iin })
        .from(transactions)
        .innerJoin(aepsReceipts, eq(aepsReceipts.transactionId, transactions.id))
        .where(
          and(
            eq(transactions.agentId, agentId),
            eq(transactions.service, "aeps"),
            isNotNull(transactions.coreId),
            inArray(aepsReceipts.iin, [...byIin.keys()]),
          ),
        )
        .groupBy(aepsReceipts.iin)
        .orderBy(desc(max(transactions.createdAt)), aepsReceipts.iin)
        .limit(5);
      const recent = rows.map(({ iin }) => byIin.get(iin)!);
      const recentIins = new Set(recent.map(({ iin }) => iin));
      return { items: [...recent, ...items.filter(({ iin }) => !recentIins.has(iin))], recent };
    },
  };
}

export type AepsCatalogue = ReturnType<typeof createAepsCatalogue>;
