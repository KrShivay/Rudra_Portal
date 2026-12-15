import { useEffect, useState } from "react";
import { useInRouterContext, useLocation } from "react-router-dom";
import { useGetWalletQuery } from "@rd/api-client";
import { MaskedBalance, Typography } from "@rd/ui";
import { useLanguage } from "./index";
import { useSession } from "./session";

const REMASK_MS = 30_000;

const balanceMessages = {
  en: {
    showLabel: "Show balance",
    hideLabel: "Hide balance",
    refreshLabel: "Refresh balance",
    unavailable: "Balance unavailable",
    loading: "Loading balance",
    availablePrefix: "Available to spend",
  },
  hi: {
    showLabel: "बैलेंस दिखाएं",
    hideLabel: "बैलेंस छिपाएं",
    refreshLabel: "बैलेंस रीफ़्रेश करें",
    unavailable: "बैलेंस उपलब्ध नहीं",
    loading: "बैलेंस लोड हो रहा है",
    availablePrefix: "खर्च के लिए उपलब्ध",
  },
} as const;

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
  const { language } = useLanguage();
  const msg = balanceMessages[language];
  const state = useMaskedWalletBalance({ skip });
  const displayAmount = amount ?? state.available;

  if (state.isError && amount === undefined) {
    return (
      <Typography variant="body2" color="text.secondary" component="div">
        {msg.unavailable}
      </Typography>
    );
  }

  return (
    <Typography variant="body2" color="text.secondary" component="div">
      {label ?? msg.availablePrefix}{" "}
      <MaskedBalance
        amount={displayAmount}
        revealed={state.revealed}
        onToggle={state.toggle}
        onRefresh={state.refresh}
        refreshing={state.refreshing}
        variant={variant}
        compact={compact}
        showLabel={msg.showLabel}
        hideLabel={msg.hideLabel}
        refreshLabel={msg.refreshLabel}
      />
    </Typography>
  );
}
