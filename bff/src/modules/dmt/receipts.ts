import { and, eq, isNull } from "drizzle-orm";
import {
  CoreUnavailableError,
  CoreOutcomeUnknownError,
  CoreProblemError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
import { bcDetailsSchema, bcResultSchema, type Transaction } from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import { dmtBeneficiaryAccounts, dmtReceipts, transactions } from "../../platform/db-schema.js";
import { isRedisUnavailable } from "../../platform/errors.js";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import type { DmtQuotes } from "./quotes.js";

type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;

export function withDmtVerificationResults(
  core: CoreClient,
  database: Database,
  keyring: Keyring & Pick<ReturnType<typeof createKeyring>, "reportReferenceHash">,
): CoreClient {
  async function project(outcome: Transaction | null) {
    if (outcome?.service !== "bc" || outcome.state !== "success") return;
    const result = bcResultSchema.safeParse(outcome.result);
    if (!result.success) return;
    const { verificationRef, verifiedName } = result.data;
    if (!verificationRef || !verifiedName) return;
    await database.db
      .update(dmtReceipts)
      .set({
        beneficiaryName: verifiedName,
        verificationRefEnc: seal(keyring, verificationRef),
        verificationRefHash: keyring.reportReferenceHash(outcome.agentId, verificationRef),
      })
      .from(transactions)
      .where(
        and(
          eq(dmtReceipts.transactionId, transactions.id),
          eq(transactions.id, outcome.clientRef),
          eq(transactions.agentId, outcome.agentId),
          eq(dmtReceipts.kind, "verify"),
          isNull(dmtReceipts.verificationRefHash),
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
        // Core already accepted the debit. The worker can recover the result by clientRef.
        throw new CoreOutcomeUnknownError("invalid_response");
      }
      return outcome;
    },
    async findTransaction(clientRef, context) {
      const outcome = await core.findTransaction(clientRef, context);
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

export function withDmtReceipts(
  core: CoreClient,
  database: Database,
  quotes: DmtQuotes,
  keyring: Keyring & Pick<ReturnType<typeof createKeyring>, "reportReferenceHash">,
): CoreClient {
  const projected = withDmtVerificationResults(core, database, keyring);
  return {
    ...projected,
    async createTransaction(input, context) {
      if (input.service === "bc") {
        const details = bcDetailsSchema.parse(input.details);
        try {
          if ("account" in details) {
            const { accountNumber, name, ifsc } = details.account;
            const bank = await core.lookupDmtIfsc(ifsc, context);
            await database.db
              .insert(dmtReceipts)
              .values({
                transactionId: input.clientRef,
                kind: "verify",
                senderMobileEnc: seal(keyring, details.senderMobile),
                beneficiaryName: name,
                bankName: bank.bank,
                accountNumberEnc: seal(keyring, accountNumber),
                ifsc,
                fee: input.amount,
              })
              .onConflictDoNothing();
          } else {
            const beneficiaries = await core.listDmtBeneficiaries(details.senderMobile, context);
            const beneficiary = beneficiaries.items.find(
              (item) => item.id === details.beneficiaryId,
            );
            // An unknown beneficiary is left for Core to reject.
            if (beneficiary) {
              const snapshot =
                details.kind === "transfer"
                  ? await quotes.find(input.agentId, details.quoteRef)
                  : undefined;
              if (details.kind === "transfer" && !snapshot) throw new Error("Quote is unavailable");
              const [stored] = await database.db
                .select({ accountNumberEnc: dmtBeneficiaryAccounts.accountNumberEnc })
                .from(dmtBeneficiaryAccounts)
                .where(eq(dmtBeneficiaryAccounts.beneficiaryId, beneficiary.id))
                .limit(1);
              await database.db
                .insert(dmtReceipts)
                .values({
                  transactionId: input.clientRef,
                  kind: details.kind,
                  senderMobileEnc: seal(keyring, details.senderMobile),
                  beneficiaryName: beneficiary.name,
                  bankName: beneficiary.bankName,
                  // Beneficiaries added outside the BFF only have Core's masked form.
                  accountNumberEnc:
                    stored?.accountNumberEnc ?? seal(keyring, beneficiary.accountMasked),
                  ifsc: beneficiary.ifsc,
                  mode: details.kind === "transfer" ? details.mode : null,
                  fee: snapshot ? snapshot.quote.fee : input.amount,
                })
                .onConflictDoNothing();
            }
          }
        } catch (error) {
          if (isRedisUnavailable(error)) throw error;
          if ("account" in details && error instanceof CoreProblemError && error.status === 404)
            throw error;
          // Core has not been called, so the existing safe-to-retry path can release the key.
          throw new CoreUnavailableError("connect_failed");
        }
      }
      return projected.createTransaction(input, context);
    },
  };
}

export function createDmtReceiptReader(database: Database, core: CoreClient, keyring: Keyring) {
  return async (agentId: string, id: string, context: CoreCallContext) => {
    const [row] = await database.db
      .select({
        kind: dmtReceipts.kind,
        senderMobileEnc: dmtReceipts.senderMobileEnc,
        beneficiaryName: dmtReceipts.beneficiaryName,
        bankName: dmtReceipts.bankName,
        accountNumberEnc: dmtReceipts.accountNumberEnc,
        ifsc: dmtReceipts.ifsc,
        mode: dmtReceipts.mode,
        fee: dmtReceipts.fee,
        verificationRefEnc: dmtReceipts.verificationRefEnc,
        total: transactions.amount,
        bankRef: transactions.partnerRef,
        completedAt: transactions.completedAt,
      })
      .from(dmtReceipts)
      .innerJoin(transactions, eq(transactions.id, dmtReceipts.transactionId))
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.agentId, agentId),
          eq(transactions.service, "bc"),
          eq(transactions.state, "success"),
        ),
      )
      .limit(1);
    if (!row?.completedAt || !row.bankRef) return undefined;
    // The bank reference and receipt stay available when Core is down.
    const outcome = row.verificationRefEnc
      ? null
      : await core.findTransaction(id, context).catch(() => null);
    const parsed = bcResultSchema.safeParse(outcome?.result);
    const utr = outcome?.agentId === agentId && parsed.success ? parsed.data.utr : undefined;
    const mode: "imps" | "neft" | undefined =
      row.mode === "imps" ? "imps" : row.mode === "neft" ? "neft" : undefined;
    const kind = row.kind === "verify" ? ("verify" as const) : ("transfer" as const);
    return {
      kind,
      senderMobile: unseal(keyring, row.senderMobileEnc),
      beneficiaryName: row.beneficiaryName,
      bankName: row.bankName,
      accountNumber: unseal(keyring, row.accountNumberEnc),
      ifsc: row.ifsc,
      ...(mode && { mode }),
      amount: kind === "transfer" ? row.total - row.fee : 0,
      fee: row.fee,
      bankRef: row.bankRef,
      ...(row.verificationRefEnc && { verificationRef: unseal(keyring, row.verificationRefEnc) }),
      ...(utr && { utr }),
      completedAt: row.completedAt.toISOString(),
    };
  };
}
