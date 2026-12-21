import { useCallback, useId, useState } from "react";
import { useStore } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { api, useListSettlementAccountsQuery, type createApiStore } from "@rd/api-client";
import { InvoiceDialog, ServicePageLayout, TodayHistory } from "@rd/history";
import { useSession } from "@rd/platform";
import {
  Alert,
  EmptyState,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  Stack,
  TickMeter,
  Typography,
} from "@rd/ui";
import { Accounts } from "./Accounts";
import { Payout } from "./Payout";
import { amountLabel, type Account, type AccountsData } from "./settlement";

const tabs = [
  { id: "payout", label: "Payout" },
  { id: "accounts", label: "Accounts" },
  { id: "today", label: "Today" },
] as const;
function rules(limits: AccountsData["limits"]) {
  const daily = Math.max(0, limits.dailyMaxPaise - limits.dailyUsedPaise);
  return [
    ["Minimum payout", amountLabel(limits.minPaise)],
    ["IMPS maximum", amountLabel(limits.impsMaxPaise)],
    ["NEFT maximum", amountLabel(limits.neftMaxPaise)],
    [
      "Daily remaining",
      <Stack gap={0.5}>
        <span>{amountLabel(daily)}</span>
        <TickMeter
          label="Daily payout limit used"
          value={limits.dailyUsedPaise}
          max={limits.dailyMaxPaise}
          valueText={amountLabel(limits.dailyUsedPaise) + " used"}
        />
      </Stack>,
    ],
  ] as const;
}
type TabId = (typeof tabs)[number]["id"];

function Settlement() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find(({ id }) => id === params.get("tab"))?.id ?? "payout";
  const transactionId = tab === "today" ? params.get("transactionId") : null;
  const panelId = useId();
  const [busy, setBusy] = useState(false);
  const store = useStore() as ReturnType<typeof createApiStore>;
  const { currentData, isError, refetch } = useListSettlementAccountsQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });

  const refresh = useCallback(() => void refetch(), [refetch]);
  function selectTab(next: TabId) {
    const updated = new URLSearchParams(params);
    updated.delete("transactionId");
    if (next === "payout") updated.delete("tab");
    else updated.set("tab", next);
    setParams(updated);
  }

  function accountAdded(account: Account) {
    store.dispatch(
      api.util.updateQueryData("listSettlementAccounts", undefined, (data) => {
        data.items = [account, ...data.items.filter(({ id }) => id !== account.id)];
      }),
    );
    refresh();
  }

  function accountDeleted(id: string) {
    store.dispatch(
      api.util.updateQueryData("listSettlementAccounts", undefined, ({ items }) => {
        const account = items.find((item) => item.id === id);
        if (account) {
          account.status = "deleted";
          account.deletedAt = new Date().toISOString();
        }
      }),
    );
    refresh();
  }

  const header = (
    <ServicePaymentHeader
      testId="settlement-header"
      icon={<ServiceIcon name="settlement" />}
      title="Settlement"
      description="Move money from your wallet to your bank account."
      navigation={
        <SegmentedTabs
          testId="settlement-navigation"
          revealOptions
          label="Settlement"
          value={tab}
          onChange={selectTab}
          tabs={tabs.map(({ id, label }) => ({
            value: id,
            label,
            id: panelId + id,
            panelId,
            disabled: busy && id !== tab,
          }))}
        />
      }
    />
  );

  return (
    <>
      {header}
      {transactionId && (
        <InvoiceDialog
          service="settlement"
          id={transactionId}
          onClose={() => setParams({ tab: "today" }, { replace: true, preventScrollReset: true })}
        />
      )}
      <Stack
        data-testid="settlement-tab-panel"
        id={panelId}
        role="tabpanel"
        aria-labelledby={panelId + tab}
        sx={{ minWidth: 0 }}
      >
        {tab === "today" ? (
          <TodayHistory
            service="settlement"
            testId="settlement-today"
            transactionHref={({ id }) =>
              `/settlement?tab=today&transactionId=${encodeURIComponent(id)}`
            }
          />
        ) : !currentData ? (
          isError ? (
            <EmptyState
              testId="settlement-load-error"
              title="Settlement accounts unavailable"
              description="Try again in a moment."
              actionLabel="Retry"
              onAction={refresh}
            />
          ) : (
            <Typography data-testid="settlement-accounts-loading" role="status">
              Loading settlement accounts…
            </Typography>
          )
        ) : tab === "accounts" ? (
          <ServicePageLayout
            service="settlement"
            rules={rules(currentData.limits)}
            payment={{}}
            form={
              <Accounts
                data={currentData}
                onAdded={accountAdded}
                onDeleted={accountDeleted}
                onBusyChange={setBusy}
              />
            }
          />
        ) : (
          <Payout
            savedAccounts={currentData.items}
            limits={currentData.limits}
            rules={rules(currentData.limits)}
            onAdded={accountAdded}
            onAccounts={() => selectTab("accounts")}
            onPayoutChanged={refresh}
            onBusyChange={setBusy}
          />
        )}
      </Stack>
    </>
  );
}

export function Component() {
  const session = useSession();
  const enabled =
    session.status === "active" &&
    session.agent.entitlements.some(
      ({ enabled, serviceCode }) => enabled && serviceCode === "settlement",
    );
  return (
    <Stack data-testid="settlement-screen" spacing={2} sx={{ minWidth: 0 }}>
      {enabled ? (
        <Settlement />
      ) : (
        <>
          <ServicePaymentHeader
            testId="settlement-access-header"
            icon={<ServiceIcon name="settlement" />}
            navigation={null}
            title="Settlement"
            description="Move money from your wallet to your bank account."
          />
          {session.status === "loading" ? (
            <Typography data-testid="settlement-loading" role="status">
              Loading settlement…
            </Typography>
          ) : (
            <Alert data-testid="settlement-unavailable" severity="info">
              Settlement is unavailable for this account.
            </Alert>
          )}
        </>
      )}
    </Stack>
  );
}
