import { useId, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { istToday } from "@rd/history";
import { useSession } from "@rd/platform";
import {
  Alert,
  Box,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  Stack,
  Typography,
} from "@rd/ui";
import { Collect } from "./Collect";
import { CmsReports } from "./CmsReports";

const tabs = [
  { value: "collect", label: "Collect" },
  { value: "today", label: "Today" },
  { value: "reports", label: "Reports" },
] as const;

function CmsAccess({ children }: { children: ReactNode }) {
  const session = useSession();
  if (session.status === "loading")
    return <Typography role="status">Loading cash collection…</Typography>;
  if (
    session.status === "active" &&
    session.agent.entitlements.some(({ enabled, serviceCode }) => enabled && serviceCode === "cms")
  )
    return children;
  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="payments" />}
        navigation={null}
        title="Cash collection"
        description="Collect cash from customers on behalf of lenders."
      />
      <Alert severity="info">Cash collection is unavailable for this account.</Alert>
    </Stack>
  );
}

function CmsPage() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((item) => item.value === params.get("tab"))?.value ?? "collect";
  const id = useId();
  const [range, setRange] = useState(() => {
    const today = istToday();
    return { from: today, to: today };
  });
  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="payments" />}
        title="Cash collection"
        description="Collect cash from customers on behalf of lenders."
        navigation={
          <SegmentedTabs
            revealOptions
            label="Cash collection"
            value={tab}
            onChange={(value) => setParams(value === "collect" ? {} : { tab: value })}
            tabs={tabs.map((item) => ({ ...item, id: id + item.value, panelId: id }))}
          />
        }
      />
      <Box id={id} role="tabpanel" aria-labelledby={id + tab} sx={{ minWidth: 0 }}>
        <Box hidden={tab !== "collect"}>
          <Collect />
        </Box>
        {(tab === "today" || tab === "reports") && (
          <CmsReports key={tab} todayOnly={tab === "today"} range={range} setRange={setRange} />
        )}
      </Box>
    </Stack>
  );
}

export function Component() {
  return (
    <CmsAccess>
      <CmsPage />
    </CmsAccess>
  );
}
