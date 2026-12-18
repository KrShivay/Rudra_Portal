import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { CoreOutcomeUnknownError, type CoreClient } from "../../core/contract/client.js";
import {
  settlementDetailsSchema,
  settlementQuoteSchema,
  settlementResultSchema,
  type Transaction,
} from "../../core/contract/schemas.js";
import type { SettlementLimits } from "../../config.js";
import type { Database } from "../../platform/db.js";
import { settlementReceipts, transactions } from "../../platform/db-schema.js";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import type { CreateTransactionInput } from "../transactions/types.js";
import {
  readySettlementAccount,
  settlementCoreCall,
  storedSettlementAccounts,
} from "./accounts.js";
import { checkSettlementAmount, invalidSettlementQuote, type SettlementQuotes } from "./quotes.js";

type Keyring = Parameters<typeof seal>[0] & Parameters<typeof unseal>[0];
type DbTransaction = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];
type Snapshot = Omit<typeof settlementReceipts.$inferInsert, "transactionId">;

export const settlementReceiptSchema = settlementQuoteSchema
  .pick({ amount: true, fee: true, gst: true, total: true })
  .extend({
    kind: z.enum(["verify", "payout"]),
    accountId: z.uuid().optional(),
    accountNumber: z.string(),
    ifsc: z.string(),
    bankName: z.string(),
    holderName: z.string(),
    mode: z.enum(["imps", "neft"]).optional(),
    bankRef: z.string().max(64),
    utr: z.string().max(64).optional(),
    verifiedName: z.string().max(80).optional(),
    verificationRef: z.string().max(64).optional(),
    completedAt: z.iso.datetime(),
  });

export function withSettlementResults(
  core: CoreClient,
  database: Database,
  keyring: Keyring & Pick<ReturnType<typeof createKeyring>, "reportReferenceHash">,
): CoreClient {
  async function project(outcome: Transaction | null) {
    if (outcome?.service !== "settlement" || !["success", "reversed"].includes(outcome.state))
      return;
    const result = settlementResultSchema.parse(outcome.result);
    const verification = result.verifiedName !== undefined;
    if (!verification && !result.utr) return;
    await database.db
      .update(settlementReceipts)
      .set(
        verification
          ? {
              holderName: result.verifiedName,
              verificationRefEnc: seal(keyring, result.verificationRef!),
              verificationRefHash: keyring.reportReferenceHash(
                outcome.agentId,
                result.verificationRef!,
              ),
            }
          : { utr: result.utr },
      )
      .from(transactions)
      .where(
        and(
          eq(settlementReceipts.transactionId, transactions.id),
          eq(transactions.id, outcome.clientRef),
          eq(transactions.agentId, outcome.agentId),
          verification
            ? and(
                eq(settlementReceipts.kind, "verify"),
                isNull(settlementReceipts.verificationRefHash),
              )
            : and(eq(settlementReceipts.kind, "payout"), isNull(settlementReceipts.utr)),
        ),
      );
  }

  return {
    ...core,
    async createTransaction(input, context) {
      const outcome = await core.createTransaction(input, context);
      try {
        await project(outcome.transaction);
      } catch {
        // The status worker can recover the accepted debit and its result.
        throw new CoreOutcomeUnknownError("invalid_response");
      }
      return outcome;
    },
    async findTransaction(id, context) {
      const outcome = await core.findTransaction(id, context);
      await project(outcome);
      return outcome;
    },
    async listTransactionChanges(query, context) {
      const page = await core.listTransactionChanges(query, context);
      for (const outcome of page.items) await project(outcome);
      return page;
    },
  };
}

export function withSettlementReceipts(
  core: CoreClient,
  database: Database,
  keyring: Keyring & Pick<ReturnType<typeof createKeyring>, "reportReferenceHash">,
  quotes: SettlementQuotes,
  limits: SettlementLimits,
) {
  return {
    ...withSettlementResults(core, database, keyring),
    // Save the snapshot with the transaction reservation, before dispatching the debit.
    async prepareSettlementReceipt(tx: DbTransaction, input: CreateTransactionInput) {
      const details = settlementDetailsSchema.parse(input.details);
      const { agentId, amount, requestId, traceparent } = input;
      const context = { requestId, ...(traceparent ? { traceparent } : {}) };
      let snapshot: Snapshot;
      if (details.kind === "verify") {
        const quote = await settlementCoreCall(() =>
          core.quoteSettlement({ agentId, kind: "verify" }, context),
        );
        if (quote.total !== amount)
          throw invalidSettlementQuote("SETTLEMENT_VERIFICATION_QUOTE_AMOUNT_CHANGED");
        const { ifsc, accountNumber } = details.account;
        const bank = await settlementCoreCall(() => core.lookupDmtIfsc(ifsc, context));
        snapshot = {
          kind: "verify",
          accountNumberEnc: seal(keyring, accountNumber),
          ifsc,
          bankName: bank.bank,
          amount: quote.amount,
          fee: quote.fee,
          gst: quote.gst,
        };
      } else {
        const { accountId, quoteRef, mode } = details;
        // Serialize use across different Idempotency-Keys. A guaranteed non-dispatch can retry.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`settlement:${agentId}:${quoteRef}`}, 0))`,
        );
        const [used] = await tx
          .select({ id: transactions.id })
          .from(settlementReceipts)
          .innerJoin(transactions, eq(transactions.id, settlementReceipts.transactionId))
          .where(
            and(
              eq(transactions.agentId, agentId),
              eq(settlementReceipts.quoteRef, quoteRef),
              sql`${transactions.reasonCode} is distinct from 'CORE_UNAVAILABLE'`,
            ),
          )
          .limit(1);
        if (used) throw invalidSettlementQuote("SETTLEMENT_VERIFICATION_QUOTE_ALREADY_USED");
        const quote = await quotes.validatePayout(agentId, details, amount);
        checkSettlementAmount(limits, quote.amount, mode);
        const account = await readySettlementAccount(core, agentId, accountId, context);
        const [stored] = await storedSettlementAccounts(tx, agentId, [accountId]);
        if (Date.parse(quote.expiresAt) <= Date.now())
          throw invalidSettlementQuote("SETTLEMENT_VERIFICATION_QUOTE_EXPIRED");
        snapshot = {
          kind: "payout",
          accountId,
          quoteRef,
          mode,
          accountNumberEnc: stored?.accountNumberEnc ?? seal(keyring, account.accountMasked),
          ifsc: account.ifsc,
          bankName: account.bankName,
          holderName: account.holderName,
          amount: quote.amount,
          fee: quote.fee,
          gst: quote.gst,
        };
      }
      return async (transactionId: string) => {
        await tx.insert(settlementReceipts).values({ ...snapshot, transactionId });
      };
    },
  };
}

export function createSettlementReceiptReader(database: Database, keyring: Keyring) {
  return async (agentId: string, id: string) => {
    const [row] = await database.db
      .select({
        receipt: settlementReceipts,
        total: transactions.amount,
        bankRef: transactions.partnerRef,
        completedAt: transactions.completedAt,
      })
      .from(settlementReceipts)
      .innerJoin(transactions, eq(transactions.id, settlementReceipts.transactionId))
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.agentId, agentId),
          eq(transactions.service, "settlement"),
          eq(transactions.state, "success"),
        ),
      );
    if (!row?.bankRef || !row.completedAt) return undefined;
    const {
      kind,
      accountId,
      accountNumberEnc,
      ifsc,
      bankName,
      holderName,
      mode,
      amount,
      fee,
      gst,
      utr,
      verificationRefEnc,
    } = row.receipt;
    return {
      kind,
      accountId: accountId ?? undefined,
      accountNumber: unseal(keyring, accountNumberEnc),
      ifsc,
      bankName,
      holderName: holderName ?? "",
      mode: mode ?? undefined,
      amount,
      fee,
      gst,
      total: row.total,
      bankRef: row.bankRef,
      utr: utr ?? undefined,
      ...(verificationRefEnc &&
        holderName && {
          verifiedName: holderName,
          verificationRef: unseal(keyring, verificationRefEnc),
        }),
      completedAt: row.completedAt.toISOString(),
    };
  };
}
