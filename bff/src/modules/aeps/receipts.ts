import { and, eq } from "drizzle-orm";
import {
  CoreProblemError,
  CoreUnavailableError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  aepsDetailsSchema,
  aepsKindSchema,
  aepsResultSchema,
} from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import { aepsReceipts, transactions } from "../../platform/db-schema.js";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import type { AepsCatalogue } from "./catalogue.js";

type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;

export function withAepsReceipts(
  core: CoreClient,
  database: Database,
  catalogue: AepsCatalogue,
  keyring: Keyring,
): CoreClient {
  return {
    ...core,
    async createTransaction(input, context) {
      if (input.service !== "aeps") return core.createTransaction(input, context);
      const details = aepsDetailsSchema.parse(input.details);
      try {
        // Core validates the IIN independently. A catalogue outage need not block a payment.
        const banks = await catalogue.banks(context).catch(() => null);
        await database.db
          .insert(aepsReceipts)
          .values({
            transactionId: input.clientRef,
            kind: details.kind,
            iin: details.iin,
            bankName: banks?.items.find(({ iin }) => iin === details.iin)?.name ?? null,
            customerMobileEnc: seal(keyring, details.customerMobile),
          })
          .onConflictDoNothing();
      } catch {
        throw new CoreUnavailableError("connect_failed");
      }

      try {
        return await core.createTransaction(input, context);
      } catch (error) {
        if (
          error instanceof CoreProblemError &&
          error.status === 409 &&
          error.code === "AGENT_AUTH_REQUIRED"
        ) {
          // Keep the code for idempotent replays. Re-throw Core's 4xx so the shared service
          // finalizes its local row even if recording the more specific rejection fails.
          await database.db
            .update(aepsReceipts)
            .set({ agentAuthRequired: true })
            .where(eq(aepsReceipts.transactionId, input.clientRef))
            .catch(() => {});
        }
        throw error;
      }
    },
  };
}

export async function hasAepsAuthRejection(database: Database, id: string) {
  const [row] = await database.db
    .select({ required: aepsReceipts.agentAuthRequired })
    .from(aepsReceipts)
    .where(eq(aepsReceipts.transactionId, id))
    .limit(1);
  return row?.required ?? false;
}

export function createAepsReceiptReader(database: Database, core: CoreClient, keyring: Keyring) {
  return async (agentId: string, id: string, context: CoreCallContext) => {
    const [row] = await database.db
      .select({
        kind: aepsReceipts.kind,
        customerMobileEnc: aepsReceipts.customerMobileEnc,
        amount: transactions.amount,
        completedAt: transactions.completedAt,
      })
      .from(aepsReceipts)
      .innerJoin(transactions, eq(transactions.id, aepsReceipts.transactionId))
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.agentId, agentId),
          eq(transactions.service, "aeps"),
          eq(transactions.state, "success"),
        ),
      )
      .limit(1);
    if (!row?.completedAt) return undefined;
    const outcome = await core.findTransaction(id, context).catch(() => null);
    if (outcome?.agentId !== agentId || outcome.service !== "aeps") return undefined;
    const result = aepsResultSchema.safeParse(outcome.result);
    if (!result.success) return undefined;
    const { bankName, aadhaarMasked, rrn, balance, miniStatement } = result.data;
    return {
      kind: aepsKindSchema.parse(row.kind),
      bankName,
      customerMobile: unseal(keyring, row.customerMobileEnc),
      aadhaarMasked,
      rrn,
      balance,
      miniStatement,
      amount: row.amount,
      completedAt: row.completedAt.toISOString(),
    };
  };
}
