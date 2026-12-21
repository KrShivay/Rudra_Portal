import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useGetPgWalletQuery } from "@rd/api-client";
import { useSession } from "@rd/platform";
import { MaskedBalance, Panel } from "@rd/ui";
import { PgLoad, usePgMessages } from "./PgForm";

export function PgWallet() {
  const msg = usePgMessages();
  const session = useSession();
  const location = useLocation();
  const query = useGetPgWalletQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const [revealed, setRevealed] = useState(false);
  useEffect(() => setRevealed(false), [location.key, session.status]);
  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => setRevealed(false), 30_000);
    return () => clearTimeout(timer);
  }, [revealed]);

  return (
    <Panel testId="pg-wallet" title={msg.wallet}>
      <MaskedBalance
        testId="pg-wallet-balance"
        variant="hero"
        amount={query.isError ? undefined : query.currentData?.balance}
        revealed={revealed && session.status === "active"}
        onToggle={() => setRevealed((value) => !value)}
        onRefresh={() => void query.refetch()}
        refreshing={query.isFetching}
        showLabel={msg.showBalance}
        hideLabel={msg.hideBalance}
        refreshLabel={msg.refreshBalance}
      />
      {query.isError && <PgLoad retry={() => void query.refetch()} />}
    </Panel>
  );
}
