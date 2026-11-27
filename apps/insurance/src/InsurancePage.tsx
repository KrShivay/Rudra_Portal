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
import { LicPremium } from "./LicPremium";
import { LicReports } from "./LicReports";
import { Renewals } from "./Renewals";

const tabs = [
  { value: "lic", label: "LIC premium" },
  { value: "renewals", label: "Renewals" },
  { value: "today", label: "Today" },
  { value: "reports", label: "Reports" },
] as const;

function InsuranceAccess({ children }: { children: ReactNode }) {
  const session = useSession();
  if (session.status === "loading")
    return <Typography role="status">Loading insurance…</Typography>;
  if (
    session.status === "active" &&
    session.agent.entitlements.some(
      ({ enabled, serviceCode }) => enabled && serviceCode === "insurance",
    )
  )
    return children;
  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="shield" />}
        navigation={null}
        title="Insurance & LIC"
        description="Pay LIC premiums and track customer renewals."
      />
      <Alert severity="info">Insurance &amp; LIC is unavailable for this account.</Alert>
    </Stack>
  );
}

function InsurancePage() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((item) => item.value === params.get("tab"))?.value ?? "lic";
  const id = useId();
  const [range, setRange] = useState(() => {
    const today = istToday();
    return { from: today, to: today };
  });
  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="shield" />}
        title="Insurance & LIC"
        description="Pay LIC premiums and track customer renewals."
        navigation={
          <SegmentedTabs
            revealOptions
            label="Insurance & LIC"
            value={tab}
            onChange={(value) => setParams(value === "lic" ? {} : { tab: value })}
            tabs={tabs.map((item) => ({ ...item, id: id + item.value, panelId: id }))}
          />
        }
      />
      <Box id={id} role="tabpanel" aria-labelledby={id + tab} sx={{ minWidth: 0 }}>
        {tab === "lic" && <LicPremium />}
        {tab === "renewals" && <Renewals />}
        {(tab === "today" || tab === "reports") && (
          <LicReports key={tab} todayOnly={tab === "today"} range={range} setRange={setRange} />
        )}
      </Box>
    </Stack>
  );
}

export function Component() {
  return (
    <InsuranceAccess>
      <InsurancePage />
    </InsuranceAccess>
  );
}
