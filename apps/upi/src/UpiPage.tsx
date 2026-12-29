import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Navigate, useSearchParams, useLocation } from "react-router-dom";
import {
  useGetUpiCollectionQuery,
  useGetDynamicQrQuery,
  useListDynamicQrQuery,
  useGetUpiLimitsQuery,
  useListUpiCollectionsQuery,
} from "@rd/api-client";
import { istToday, ServicePageLayout } from "@rd/history";
import { isEarlierPaymentsView, useServiceOff, useLanguage, useSession } from "@rd/platform";
import {
  Alert,
  Button,
  EmptyState,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  Stack,
  Typography,
} from "@rd/ui";
import { DynamicQr } from "./DynamicQr";
import { upiMessages } from "./messages";
import { MerchantHistory } from "./MerchantHistory";
import { History } from "./History";
import { QrPanel } from "./QrPanel";
import { Withdraw } from "./Withdraw";
import { amountLabel, statuses, type Collection, type Limits } from "./upi";

const tabs = [
  { id: "withdraw", label: "Withdraw" },
  { id: "dynamic", label: "" },
  { id: "history", label: "History" },
] as const;
type TabId = (typeof tabs)[number]["id"];
const title = "UPI cash withdrawal";
const description = "The customer pays by UPI QR and you give them cash.";

function rules(limits: Limits) {
  const remaining = Math.max(0, limits.dailyMax - limits.dailyUsed);
  return [
    ["Minimum", amountLabel(limits.minAmount)],
    ["Maximum", amountLabel(limits.maxAmount)],
    ["Daily remaining", amountLabel(remaining), "highlight"],
    ["QR valid for", `${Math.round(limits.qrValiditySeconds / 60)} min`, "other"],
  ] as const;
}

function Upi() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find(({ id }) => id === params.get("tab"))?.id ?? "withdraw";
  const { language } = useLanguage();
  const msg = upiMessages[language];
  const merchant = params.get("kind") === "dynamic_qr";
  const handoff = Number(params.get("amount"));
  const collectionId = tab === "history" ? params.get("id") : null;
  const period = params.get("period");
  const redirectToReports =
    params.get("tab") === "reports" ||
    (tab === "history" &&
      !collectionId &&
      ((period !== null && period !== "today") || params.has("from") || params.has("to")));
  const collection = useGetUpiCollectionQuery(
    { id: collectionId ?? "" },
    { skip: !collectionId || redirectToReports || merchant, refetchOnMountOrArgChange: true },
  );
  const dynamic = useGetDynamicQrQuery(
    { id: collectionId ?? "" },
    { skip: !collectionId || !merchant },
  );
  const detail = merchant ? dynamic : collection;
  const current =
    merchant && dynamic.currentData
      ? { ...dynamic.currentData, customerMobile: "" }
      : collection.currentData;
  const panelId = useId();
  const [active, setActive] = useState<Collection>();
  const prevTab = useRef(tab);
  useEffect(() => {
    if (prevTab.current === "withdraw" && tab !== "withdraw") setActive(undefined);
    prevTab.current = tab;
  }, [tab]);
  const limits = useGetUpiLimitsQuery(undefined, {
    skip: redirectToReports,
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });

  const today = istToday();
  const merchantRecent = useListDynamicQrQuery(
    { from: today, to: today, limit: 10 },
    { skip: tab !== "dynamic" || redirectToReports, refetchOnMountOrArgChange: true },
  );
  const recent = useListUpiCollectionsQuery(
    { from: today, to: today, limit: 10 },
    { skip: redirectToReports, refetchOnMountOrArgChange: true },
  );

  if (redirectToReports) {
    const target = new URLSearchParams({ service: "upi" });
    for (const key of ["period", "from", "to"] as const) {
      const value = params.get(key);
      if (value) target.set(key, value);
    }
    return <Navigate to={`/reports?${target}`} replace />;
  }
  const activityQuery = tab === "dynamic" ? merchantRecent : recent;
  const activity = {
    href: "/upi?tab=history",
    onViewAll: () => selectTab("history"),
    items: activityQuery.currentData?.items.map(({ id, amount, createdAt, status }) => ({
      id,
      amount,
      createdAt,
      state: statuses[status].badge,
      label: statuses[status].label,
    })),
    failed: activityQuery.isError,
    retry: () => void activityQuery.refetch(),
  };
  const frame = (form: ReactNode, preview?: { label: string; delta: number }) => (
    <ServicePageLayout
      activity={activity}
      rules={tab === "withdraw" && limits.currentData ? rules(limits.currentData) : undefined}
      payment={{ preview }}
      form={form}
    />
  );

  function selectTab(next: TabId, replace = false) {
    const updated = new URLSearchParams(params);
    updated.delete("id");
    updated.delete("kind");
    updated.delete("amount");
    updated.delete("period");
    updated.delete("from");
    updated.delete("to");
    if (next === "withdraw") updated.delete("tab");
    else updated.set("tab", next);
    setParams(updated, replace ? { replace: true } : undefined);
  }

  function open(collection: Collection) {
    if (collection.status === "pending") {
      setActive(collection);
      selectTab("withdraw");
      return;
    }
    const updated = new URLSearchParams(params);
    updated.set("tab", "history");
    updated.set("id", collection.id);
    setParams(updated, { replace: true });
  }

  let content;
  if (collectionId) {
    content = (
      <Stack spacing={2}>
        <Button
          testId="upi-history-all"
          onClick={() => selectTab("history", true)}
          sx={{ alignSelf: "flex-start" }}
        >
          All withdrawals
        </Button>
        {current ? (
          <QrPanel
            key={collectionId}
            initial={current}
            merchant={merchant}
            frame={frame}
            inHistory
            onDone={() => selectTab("history", true)}
          />
        ) : detail.isError ? (
          <EmptyState
            testId="upi-collection-error"
            title="Collection status unavailable"
            actionLabel="Check again"
            onAction={() => void detail.refetch()}
          />
        ) : (
          <Typography role="status" data-testid="upi-collection-loading">
            Loading collection…
          </Typography>
        )}
      </Stack>
    );
  } else if (tab === "history")
    content = (
      <Stack spacing={2}>
        <History onOpen={open} />
        <MerchantHistory />
      </Stack>
    );
  else if (tab === "dynamic") content = <DynamicQr frame={frame} />;
  else if (active)
    content = (
      <QrPanel
        key={active.id}
        initial={active}
        frame={frame}
        onDone={() => {
          setActive(undefined);
          void limits.refetch();
        }}
      />
    );
  else if (limits.currentData)
    content = (
      <Withdraw
        initialAmount={Number.isSafeInteger(handoff) && handoff > 0 ? handoff : undefined}
        limits={limits.currentData}
        frame={frame}
        onCreated={setActive}
      />
    );
  else if (limits.isError)
    content = (
      <EmptyState
        testId="upi-withdraw-unavailable"
        title="UPI cash withdrawal unavailable"
        actionLabel="Retry"
        onAction={() => void limits.refetch()}
      />
    );
  else
    content = (
      <Typography role="status" data-testid="upi-loading">
        Loading UPI cash withdrawal…
      </Typography>
    );

  return (
    <>
      <ServicePaymentHeader
        testId="upi-header"
        icon={<ServiceIcon name="qr" />}
        title={tab === "dynamic" || merchant ? msg.dynamic : title}
        description={tab === "dynamic" || merchant ? msg.dynamicDescription : description}
        navigation={
          <SegmentedTabs
            testId="upi-navigation"
            revealOptions
            label={title}
            value={tab}
            onChange={selectTab}
            tabs={tabs.map(({ id, label }) => ({
              value: id,
              label: id === "dynamic" ? msg.dynamic : label,
              id: panelId + id,
              panelId,
            }))}
          />
        }
      />
      <Stack
        id={panelId}
        role="tabpanel"
        data-testid="upi-panel"
        aria-labelledby={panelId + tab}
        sx={{ minWidth: 0 }}
      >
        {content}
      </Stack>
    </>
  );
}

export function Component() {
  const session = useSession();
  const off = useServiceOff();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const enabled =
    !off &&
    session.status === "active" &&
    session.agent.entitlements.some(({ enabled, serviceCode }) => enabled && serviceCode === "upi");
  return (
    <Stack spacing={2} data-testid="upi-screen" sx={{ minWidth: 0 }}>
      {enabled ? (
        <Upi />
      ) : (
        <>
          <ServicePaymentHeader
            testId="upi-header"
            icon={<ServiceIcon name="qr" />}
            navigation={null}
            title={title}
            description={description}
          />
          {session.status === "loading" ? (
            <Typography role="status" data-testid="upi-loading">
              Loading UPI cash withdrawal…
            </Typography>
          ) : isEarlierPaymentsView(pathname, params) ? (
            <Stack spacing={2}>
              <History />
              <MerchantHistory />
            </Stack>
          ) : (
            <Alert severity="info" data-testid="upi-access-unavailable">
              UPI cash withdrawal is unavailable for this account.
            </Alert>
          )}
        </>
      )}
    </Stack>
  );
}
