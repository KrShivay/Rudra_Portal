import { useId, useState, type ReactNode } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import {
  useGetUpiCollectionQuery,
  useGetUpiLimitsQuery,
  useListUpiCollectionsQuery,
} from "@rd/api-client";
import { istToday, ServicePageLayout } from "@rd/history";
import { useSession } from "@rd/platform";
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
import { History } from "./History";
import { QrPanel } from "./QrPanel";
import { Withdraw } from "./Withdraw";
import { amountLabel, statuses, type Collection, type Limits } from "./upi";

const tabs = [
  { id: "withdraw", label: "Withdraw" },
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
    ["Daily remaining", amountLabel(remaining)],
    ["QR valid for", `${Math.round(limits.qrValiditySeconds / 60)} min`],
  ] as const;
}

function Upi() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find(({ id }) => id === params.get("tab"))?.id ?? "withdraw";
  const collectionId = tab === "history" ? params.get("id") : null;
  const period = params.get("period");
  const redirectToReports =
    params.get("tab") === "reports" ||
    (tab === "history" &&
      !collectionId &&
      ((period !== null && period !== "today") || params.has("from") || params.has("to")));
  const collection = useGetUpiCollectionQuery(
    { id: collectionId ?? "" },
    { skip: !collectionId || redirectToReports, refetchOnMountOrArgChange: true },
  );
  const panelId = useId();
  const [active, setActive] = useState<Collection>();
  const limits = useGetUpiLimitsQuery(undefined, {
    skip: redirectToReports,
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });

  const today = istToday();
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
  const activity = {
    href: "/upi?tab=history",
    items: recent.currentData?.items.map(({ id, amount, createdAt, status }) => ({
      id,
      amount,
      createdAt,
      state: statuses[status].badge,
      label: statuses[status].label,
    })),
    failed: recent.isError,
    retry: () => void recent.refetch(),
  };
  const frame = (form: ReactNode, preview?: { label: string; delta: number }) => (
    <ServicePageLayout
      activity={activity}
      rules={limits.currentData ? rules(limits.currentData) : undefined}
      payment={{ preview }}
      form={form}
    />
  );

  function selectTab(next: TabId) {
    const updated = new URLSearchParams(params);
    updated.delete("id");
    updated.delete("period");
    updated.delete("from");
    updated.delete("to");
    if (next === "withdraw") updated.delete("tab");
    else updated.set("tab", next);
    setParams(updated);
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
    setParams(updated);
  }

  let content;
  if (collectionId) {
    content = (
      <Stack spacing={2}>
        <Button onClick={() => selectTab("history")} sx={{ alignSelf: "flex-start" }}>
          All withdrawals
        </Button>
        {collection.currentData ? (
          <QrPanel
            key={collectionId}
            initial={collection.currentData}
            frame={frame}
            inHistory
            onDone={() => selectTab("history")}
          />
        ) : collection.isError ? (
          <EmptyState title="Collection status unavailable">
            <Button onClick={() => void collection.refetch()}>Check again</Button>
          </EmptyState>
        ) : (
          <Typography role="status">Loading collection…</Typography>
        )}
      </Stack>
    );
  } else if (tab === "history") content = <History onOpen={open} />;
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
    content = <Withdraw limits={limits.currentData} frame={frame} onCreated={setActive} />;
  else if (limits.isError)
    content = (
      <EmptyState title="UPI cash withdrawal unavailable">
        <Button onClick={() => void limits.refetch()}>Retry</Button>
      </EmptyState>
    );
  else content = <Typography role="status">Loading UPI cash withdrawal…</Typography>;

  return (
    <>
      <ServicePaymentHeader
        icon={<ServiceIcon name="qr" />}
        title={title}
        description={description}
        navigation={
          <SegmentedTabs
            revealOptions
            label={title}
            value={tab}
            onChange={selectTab}
            tabs={tabs.map(({ id, label }) => ({
              value: id,
              label,
              id: panelId + id,
              panelId,
            }))}
          />
        }
      />
      <Stack id={panelId} role="tabpanel" aria-labelledby={panelId + tab} sx={{ minWidth: 0 }}>
        {content}
      </Stack>
    </>
  );
}

export function Component() {
  const session = useSession();
  const enabled =
    session.status === "active" &&
    session.agent.entitlements.some(({ enabled, serviceCode }) => enabled && serviceCode === "upi");
  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      {enabled ? (
        <Upi />
      ) : (
        <>
          <ServicePaymentHeader
            icon={<ServiceIcon name="qr" />}
            navigation={null}
            title={title}
            description={description}
          />
          {session.status === "loading" ? (
            <Typography role="status">Loading UPI cash withdrawal…</Typography>
          ) : (
            <Alert severity="info">UPI cash withdrawal is unavailable for this account.</Alert>
          )}
        </>
      )}
    </Stack>
  );
}
