import { useId, type ReactNode } from "react";
import { Link, Navigate, useSearchParams, useLocation } from "react-router-dom";
import { isEarlierPaymentsView, useServiceOff, useSession } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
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
] as const;

function InsuranceAccess({ children }: { children: ReactNode }) {
  const session = useSession();
  const off = useServiceOff();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  if (session.status === "loading")
    return (
      <Typography data-testid="insurance-loading" role="status">
        Loading insurance…
      </Typography>
    );
  if (
    !off &&
    session.status === "active" &&
    session.agent.entitlements.some(
      ({ enabled, serviceCode }) => enabled && serviceCode === "insurance",
    )
  )
    return children;
  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        testId="insurance-access-header"
        icon={<ServiceIcon name="shield" />}
        navigation={null}
        title="Insurance & LIC"
        description="Pay LIC premiums and track customer renewals."
      />
      {isEarlierPaymentsView(pathname, params) ? (
        <LicReports />
      ) : (
        <Alert data-testid="insurance-unavailable" severity="info">
          Insurance &amp; LIC is unavailable for this account.
        </Alert>
      )}
    </Stack>
  );
}

function InsurancePage() {
  const [params, setParams] = useSearchParams();
  const id = useId();
  if (params.get("tab") === "reports") return <Navigate to="/reports?service=insurance" replace />;
  const tab = tabs.find((item) => item.value === params.get("tab"))?.value ?? "lic";
  return (
    <Stack data-testid="insurance-screen" spacing={2}>
      <ServicePaymentHeader
        testId="insurance-header"
        icon={<ServiceIcon name="shield" />}
        title="Insurance & LIC"
        description="Pay LIC premiums and track customer renewals."
        navigation={
          <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
            <SegmentedTabs
              testId="insurance-navigation"
              revealOptions
              label="Insurance & LIC"
              value={tab}
              onChange={(value) => setParams(value === "lic" ? {} : { tab: value })}
              tabs={tabs.map((item) => ({ ...item, id: id + item.value, panelId: id }))}
            />
            {tab !== "lic" && (
              <Button
                testId="insurance-reports-link"
                component={Link}
                to="/reports?service=insurance"
              >
                All reports
              </Button>
            )}
          </Stack>
        }
      />
      <Box
        data-testid="insurance-tab-panel"
        id={id}
        role="tabpanel"
        aria-labelledby={id + tab}
        sx={{ minWidth: 0 }}
      >
        {tab === "lic" && <LicPremium />}
        {tab === "renewals" && <Renewals />}
        {tab === "today" && <LicReports />}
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
