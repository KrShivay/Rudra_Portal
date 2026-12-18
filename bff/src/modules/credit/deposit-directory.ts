import { and, asc, eq, sql } from "drizzle-orm";
import { creditAccounts } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { cashBranchPageSize, type CashBranchQuery } from "./deposit-schemas.js";
import type { CreditDb } from "./repository.js";

const { id, bankName, accountLast4, ifsc, modes, active, depositDetails, cashBranches } =
  creditAccounts;

export function createDepositDirectory(db: CreditDb) {
  return {
    async depositBanks() {
      const accounts = await db
        .select({
          id,
          bankName,
          accountLast4,
          ifsc,
          modes,
          depositDetails,
          hasCashBranches: sql<boolean>`jsonb_array_length(${cashBranches}) > 0`,
        })
        .from(creditAccounts)
        .where(eq(active, true))
        .orderBy(asc(bankName), asc(id));
      return {
        banks: accounts.map((account) => {
          const cash = account.modes.includes("cash");
          const { depositDetails: details } = account;
          return {
            ...account,
            modes: details?.acceptsCheque ? [...account.modes, "cheque" as const] : account.modes,
            hasCashBranches: cash && account.hasCashBranches,
            depositDetails: details && {
              ...details,
              challanTemplate: cash ? details.challanTemplate : null,
            },
          };
        }),
      };
    },
    async depositBranches(accountId: string, { search = "", offset = 0 }: CashBranchQuery) {
      const [account] = await db
        .select({ cashBranches, modes })
        .from(creditAccounts)
        .where(and(eq(id, accountId), eq(active, true)));
      if (!account?.modes.includes("cash"))
        throw new ApplicationError(404, "NOT_FOUND", "Cash deposit account unavailable", {
          reason: "CREDIT_CASH_DEPOSIT_ACCOUNT_UNAVAILABLE",
        });

      const term = search.toLowerCase();
      const matches = account.cashBranches.filter((branch) =>
        Object.values(branch).some((value) => value.toLowerCase().includes(term)),
      );
      const end = offset + cashBranchPageSize;
      return {
        items: matches.slice(offset, end),
        nextOffset: end < matches.length ? end : null,
      };
    },
  };
}
