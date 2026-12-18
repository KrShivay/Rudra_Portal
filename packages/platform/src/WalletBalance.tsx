import { usePlatformMessages } from "./i18n";
import { useEffect, useState } from "react";
import { useInRouterContext, useLocation } from "react-router-dom";
import { useGetWalletQuery } from "@rd/api-client";
import { MaskedBalance, Typography } from "@rd/ui";
import { useSession } from "./session";

const REMASK_MS = 30_000;

function useOptionalLocationKey() {
  const inRouter = useInRouterContext();
  if (!inRouter) return "";
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const location = useLocation();
  return `${location.pathname}${location.search}${location.hash}`;
}

export function useMaskedWalletBalance(options?: { skip?: boolean; refetchOnFocus?: boolean }) {
  const session = useSession();
  const locationKey = useOptionalLocationKey();
  const wallet = useGetWalletQuery(undefined, {
    skip: options?.skip,
    refetchOnFocus: options?.refetchOnFocus,
  });
  const [revealed, setRevealed] = useState(false);

  // Re-mask on route change.
  useEffect(() => {
    setRevealed(false);
  }, [locationKey]);

  // Re-mask on session lock or sign-out.
  useEffect(() => {
    if (session.status !== "active") {
      setRevealed(false);
    }
  }, [session.status]);

  // Re-mask 30 seconds after reveal.
  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => setRevealed(false), REMASK_MS);
    return () => clearTimeout(timer);
  }, [revealed]);

  const data = wallet.currentData ?? wallet.data;
  const ready = data && !wallet.isError ? data : undefined;

  return {
    revealed,
    setRevealed,
    toggle: () => setRevealed((v) => !v),
    refresh: () => void wallet.refetch(),
    refreshing: wallet.isFetching,
    available: ready ? (ready.available ?? ready.balance) : undefined,
    held: ready?.held,
    isError: wallet.isError,
    isLoading: !ready && !wallet.isError,
    wallet,
  };
}

export type WalletBalanceProps = {
  /** Override available balance in paise (e.g. min(senderLimit, walletBalance)). */
  amount?: number;
  label?: string;
  variant?: "inline" | "hero";
  compact?: boolean;
  skip?: boolean;
};

export function WalletBalance({
  amount,
  label,
  variant = "inline",
  compact = false,
  skip = false,
}: WalletBalanceProps) {
  const msg = usePlatformMessages();
  const state = useMaskedWalletBalance({ skip });
  const displayAmount = amount ?? state.available;

  if (state.isError && amount === undefined) {
    return (
      <Typography variant="body2" color="text.secondary" component="div">
        {msg.balanceUnavailable}
      </Typography>
    );
  }

  return (
    <Typography variant="body2" color="text.secondary" component="div">
      {label ?? msg.availableBalance}{" "}
      <MaskedBalance
        amount={displayAmount}
        revealed={state.revealed}
        onToggle={state.toggle}
        onRefresh={state.refresh}
        refreshing={state.refreshing}
        variant={variant}
        compact={compact}
        showLabel={msg.showBalance}
        hideLabel={msg.hideBalance}
        refreshLabel={msg.refreshBalance}
      />
    </Typography>
  );
}
