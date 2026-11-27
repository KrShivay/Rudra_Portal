import { useEffect, useState } from "react";
import type { ListSettlementAccountsApiResponse } from "@rd/api-client";
import { formColumnSx, formatInr, formatIst } from "@rd/ui";

export type AccountsData = ListSettlementAccountsApiResponse;
export type Account = AccountsData["items"][number];
export type Mode = "imps" | "neft";

export const amountLabel = (paise: number) => formatInr(paise / 100);
export const accountLabel = (account: Account) =>
  `${account.holderName} · ${account.bankName} · ${account.accountNumber}`;
export const availableFrom = (account: Account) =>
  `Available from ${formatIst(account.payoutAllowedAt)}`;
export const isCoolingDown = (account: Account) => Date.parse(account.payoutAllowedAt) > Date.now();

export function useAccountAvailability(accounts: Account[]) {
  const [, refresh] = useState(0);
  const next = Math.min(
    ...accounts.filter(isCoolingDown).map(({ payoutAllowedAt }) => Date.parse(payoutAllowedAt)),
  );
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => refresh((value) => value + 1), Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
  }, [next]);
}

export function parsePaise(input: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(input)) return undefined;
  const [whole, fraction = ""] = input.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export const errorCode = (error: unknown) =>
  (error as { data?: { code?: string } } | undefined)?.data?.code;

export const formColumns = formColumnSx;
