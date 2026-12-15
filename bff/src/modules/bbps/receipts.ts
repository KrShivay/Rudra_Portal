import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  CoreUnavailableError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
import { bbpsDetailsSchema, bbpsResultSchema } from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import { isRedisUnavailable } from "../../platform/errors.js";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import { bbpsReceipts, transactions } from "../../platform/db-schema.js";
import type { BbpsCatalogue } from "./catalogue.js";

type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;

export function withBbpsReceipts(
  core: CoreClient,
  database: Database,
  catalogue: BbpsCatalogue,
  keyring: Keyring,
): CoreClient {
  return {
    ...core,
    async createTransaction(input, context) {
      if (input.service === "bbps") {
        const details = bbpsDetailsSchema.parse(input.details);
        try {
          const { biller, bill, quote } = await catalogue.validatePayment(
            input.agentId,
            details,
            input.amount,
          );
          await database.db
            .insert(bbpsReceipts)
            .values({
              transactionId: input.clientRef,
              billerName: biller.name,
              category: biller.category,
              paramsMasked: Object.fromEntries(
                Object.entries(details.params).map(([name, value]) => [
                  name,
                  `••••${value.slice(-4)}`,
                ]),
              ),
              paramsEnc: seal(keyring, JSON.stringify(details.params)),
              customerName: bill?.customerName,
              billNumber: bill?.billNumber,
              paymentSummary: {
                billAmount: quote.billAmount,
                fee: quote.fee,
                ...(bill?.card && { card: bill.card }),
                ...(details.payer && {
                  payerDocumentMasked: `••••${details.payer.documentNumber.slice(-4)}`,
                }),
              },
            })
            .onConflictDoNothing();
        } catch (error) {
          if (isRedisUnavailable(error)) throw error;
          // Core has not been called, so the existing safe-to-retry path can release the key.
          throw new CoreUnavailableError("connect_failed");
        }
      }
      return core.createTransaction(input, context);
    },
  };
}

export function createBbpsReceiptReader(database: Database, core: CoreClient, keyring: Keyring) {
  return async (agentId: string, id: string, context: CoreCallContext) => {
    const [row] = await database.db
      .select({
        billerName: bbpsReceipts.billerName,
        category: bbpsReceipts.category,
        paramsMasked: bbpsReceipts.paramsMasked,
        paramsEnc: bbpsReceipts.paramsEnc,
        customerName: bbpsReceipts.customerName,
        billNumber: bbpsReceipts.billNumber,
        paymentSummary: bbpsReceipts.paymentSummary,
        amount: transactions.amount,
        bbpsRef: transactions.partnerRef,
        completedAt: transactions.completedAt,
      })
      .from(bbpsReceipts)
      .innerJoin(transactions, eq(transactions.id, bbpsReceipts.transactionId))
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.agentId, agentId),
          eq(transactions.service, "bbps"),
          eq(transactions.state, "success"),
        ),
      )
      .limit(1);
    if (!row?.completedAt || !row.bbpsRef) return undefined;
    // The reference and receipt stay available when Core is down.
    const outcome = await core.findTransaction(id, context).catch(() => null);
    const parsed = bbpsResultSchema.safeParse(outcome?.result);
    const approvalRef =
      outcome?.agentId === agentId && parsed.success ? parsed.data.approvalRef : undefined;
    return {
      billerName: row.billerName,
      category: row.category,
      // Rows from before the sealed column only have the masked values.
      params: row.paramsEnc
        ? z.record(z.string(), z.string()).parse(JSON.parse(unseal(keyring, row.paramsEnc)))
        : row.paramsMasked,
      ...(row.customerName && { customerName: row.customerName }),
      ...(row.billNumber && { billNumber: row.billNumber }),
      amount: row.amount,
      ...row.paymentSummary,
      bbpsRef: row.bbpsRef,
      ...(approvalRef && { approvalRef }),
      completedAt: row.completedAt.toISOString(),
    };
  };
}
