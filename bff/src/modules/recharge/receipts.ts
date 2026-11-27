import { and, eq } from "drizzle-orm";
import { CoreUnavailableError, type CoreClient } from "../../core/contract/client.js";
import { rechargeDetailsSchema, rechargeKindSchema } from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import { rechargeReceipts, transactions } from "../../platform/db-schema.js";
import type { RechargeCatalogue } from "./catalogue.js";

type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;

export function withRechargeReceipts(
  core: CoreClient,
  database: Database,
  catalogue: RechargeCatalogue,
  keyring: Keyring,
): CoreClient {
  return {
    ...core,
    async createTransaction(input, context) {
      if (input.service === "recharge") {
        const details = rechargeDetailsSchema.parse(input.details);
        // Persist the receipt snapshot before Core can debit, including when its response is lost.
        const [operators, circles] = await Promise.all([
          catalogue.operators({ kind: details.kind }, context).catch(() => undefined),
          details.circleCode ? catalogue.circles(context).catch(() => undefined) : undefined,
        ]);
        const operatorName =
          operators?.items.find((item) => item.code === details.operatorCode)?.name ??
          details.operatorCode;
        const circleName =
          circles?.items.find((item) => item.code === details.circleCode)?.name ??
          details.circleCode;
        try {
          await database.db
            .insert(rechargeReceipts)
            .values({
              transactionId: input.clientRef,
              kind: details.kind,
              operatorName,
              circleName,
              numberLast4: details.number.slice(-4),
              numberEnc: seal(keyring, details.number),
            })
            .onConflictDoNothing();
        } catch {
          // Core has not been called. Use the existing safe-to-retry transaction path.
          throw new CoreUnavailableError("connect_failed");
        }
      }
      return core.createTransaction(input, context);
    },
  };
}

export function createRechargeReceiptReader(database: Database, keyring: Keyring) {
  return async (agentId: string, id: string) => {
    const [row] = await database.db
      .select({
        kind: rechargeReceipts.kind,
        operatorName: rechargeReceipts.operatorName,
        circleName: rechargeReceipts.circleName,
        numberLast4: rechargeReceipts.numberLast4,
        numberEnc: rechargeReceipts.numberEnc,
        amount: transactions.amount,
        operatorRef: transactions.partnerRef,
        completedAt: transactions.completedAt,
      })
      .from(rechargeReceipts)
      .innerJoin(transactions, eq(transactions.id, rechargeReceipts.transactionId))
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.agentId, agentId),
          eq(transactions.service, "recharge"),
          eq(transactions.state, "success"),
        ),
      )
      .limit(1);
    if (!row || !row.completedAt || row.operatorRef === null) return undefined;
    return {
      kind: rechargeKindSchema.parse(row.kind),
      operatorName: row.operatorName,
      ...(row.circleName && { circleName: row.circleName }),
      // Rows from before the sealed column only have the last four digits.
      number: row.numberEnc ? unseal(keyring, row.numberEnc) : `••••${row.numberLast4}`,
      amount: row.amount,
      operatorRef: row.operatorRef,
      completedAt: row.completedAt.toISOString(),
    };
  };
}
