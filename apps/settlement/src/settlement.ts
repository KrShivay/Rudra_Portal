import { useEffect, useState } from "react";
import type { ListSettlementAccountsApiResponse } from "@rd/api-client";
import { settlementMessages } from "./messages";
import { formColumnSx, formatDateTime, formatInr } from "@rd/ui";

export type AccountsData = ListSettlementAccountsApiResponse;
export type Account = AccountsData["items"][number];
export type Mode = "imps" | "neft";

export const amountLabel = (paise: number) => formatInr(paise / 100);
export const accountLabel = (account: Account) =>
  `${account.holderName} · ${account.bankName} · ${account.accountNumber}`;
export const availableFrom = (
  account: Account,
  language: keyof typeof settlementMessages = "en",
) =>
  account.payoutAllowedAt
    ? settlementMessages[language].availableFrom(formatDateTime(account.payoutAllowedAt))
    : settlementMessages[language].payoutUnavailable;
export const isCoolingDown = (account: Account) =>
  !account.payoutAllowedAt || Date.parse(account.payoutAllowedAt) > Date.now();

export function useAccountAvailability(accounts: Account[]) {
  const [, refresh] = useState(0);
  const next = Math.min(
    ...accounts.flatMap(({ payoutAllowedAt }) => {
      const time = Date.parse(payoutAllowedAt ?? "");
      return time > Date.now() ? [time] : [];
    }),
  );
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const delay = next - Date.now();
      if (delay <= 0) refresh((value) => value + 1);
      else timer = setTimeout(schedule, Math.min(2_147_483_647, delay));
    }
    schedule();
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
