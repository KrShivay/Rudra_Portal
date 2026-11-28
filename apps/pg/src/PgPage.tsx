import { useId } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import {
  useGetPgConfigQuery,
  useListPgAccountsQuery,
  useListPgPaymentsQuery,
} from "@rd/api-client";
import { istToday, ServicePageLayout } from "@rd/history";
import { useSession } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  EmptyState,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  Stack,
  Typography,
} from "@rd/ui";
import { Collect } from "./Collect";
import { Accounts } from "./Accounts";
import { PgReports } from "./PgReports";
import { money, statuses } from "./pg";

const tabs = [
  { value: "collect", label: "Collect" },
  { value: "today", label: "Today" },
  { value: "accounts", label: "Accounts" },
] as const;

export function PgAccess({ children }: { children: React.ReactNode }) {
  const session = useSession();
  if (session.status === "loading")
    return <Typography role="status">Loading card payments…</Typography>;
  if (
    session.status === "active" &&
    session.agent.entitlements.some((item) => item.enabled && item.serviceCode === "pg")
  )
    return children;
  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="card" />}
        navigation={null}
        title="Card payments"
        description="Collect card and net banking payments from your customers."
      />
      <Alert severity="info">Card payments are unavailable for this account.</Alert>
    </Stack>
  );
}

function Collection() {
  const config = useGetPgConfigQuery();
  const accounts = useListPgAccountsQuery(undefined, { refetchOnMountOrArgChange: true });
  const today = istToday();
  const recent = useListPgPaymentsQuery(
    { from: today, to: today, limit: 10 },
    { refetchOnMountOrArgChange: true },
  );
  const activity = {
    href: "/pg?tab=today",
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
  if (config.isError || accounts.isError) {
    return (
      <EmptyState title="Card payments unavailable">
        <Button
          onClick={() => {
            void config.refetch();
            void accounts.refetch();
          }}
        >
          Retry
        </Button>
      </EmptyState>
    );
  }
  if (!config.currentData || !accounts.currentData)
    return <Typography role="status">Loading payment options…</Typography>;
  const { minAmount, maxAmount, sessionValiditySeconds, feeSlabs } = config.currentData;
  const frame = (form: React.ReactNode, preview?: { label: string; delta: number }) => (
    <ServicePageLayout
      activity={activity}
      payment={{ preview }}
      rules={[
        ["Amount range", `${money(minAmount)} to ${money(maxAmount)}`],
        ["Payment session", `${sessionValiditySeconds} seconds`],
        ...feeSlabs.map(
          (slab) =>
            [
              `${slab.cardType ? `${slab.cardType} card` : "Net banking"} · ${money(slab.minAmount)} to ${money(slab.maxAmount)}`,
              `${slab.basisPoints / 100}%`,
            ] as const,
        ),
      ]}
      form={form}
    />
  );
  return (
    <Collect
      config={config.currentData}
      accounts={accounts.currentData.items.filter(({ status }) => status === "active")}
      frame={frame}
    />
  );
}

function PgPage() {
  const [params, setParams] = useSearchParams();
  const id = useId();
  if (params.get("tab") === "reports") return <Navigate to="/reports?service=pg" replace />;
  const tab = tabs.find((item) => item.value === params.get("tab"))?.value ?? "collect";
  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="card" />}
        title="Card payments"
        description="Collect card and net banking payments from your customers."
        wrapNavigation
        navigation={
          <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
            <SegmentedTabs
              revealOptions
              label="Card payments"
              value={tab}
              onChange={(value) => setParams(value === "collect" ? {} : { tab: value })}
              tabs={tabs.map((item) => ({ ...item, id: id + item.value, panelId: id }))}
            />
            <Button component={Link} to="/reports?service=pg">
              All reports
            </Button>
          </Stack>
        }
      />
      <Box id={id} role="tabpanel" aria-labelledby={id + tab} sx={{ minWidth: 0 }}>
        {tab === "collect" && <Collection />}
        {tab === "accounts" && <Accounts />}
        {tab === "today" && <PgReports />}
      </Box>
    </Stack>
  );
}

export function Component() {
  return (
    <PgAccess>
      <PgPage />
    </PgAccess>
  );
}
