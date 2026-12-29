import { useId, type ReactNode } from "react";
import { Link, Navigate, useSearchParams, useLocation } from "react-router-dom";
import { isEarlierPaymentsView, useServiceOff, useLanguage, useSession } from "@rd/platform";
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
import { Collect } from "./Collect";
import { CmsReports } from "./CmsReports";

import { CashPickup } from "./CashPickup";
import { pickupMessages } from "./pickup-messages";

const tabs = [
  { value: "collect", label: "Collect" },
  { value: "pickup", label: pickupMessages.en.title },
  { value: "today", label: "Today" },
] as const;

function CmsAccess({ children }: { children: ReactNode }) {
  const session = useSession();
  const off = useServiceOff();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  if (session.status === "loading")
    return (
      <Typography data-testid="cms-loading" role="status">
        Loading cash collection…
      </Typography>
    );
  if (
    !off &&
    session.status === "active" &&
    session.agent.entitlements.some(({ enabled, serviceCode }) => enabled && serviceCode === "cms")
  )
    return children;
  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        testId="cms-access-header"
        icon={<ServiceIcon name="payments" />}
        navigation={null}
        title="Cash collection"
        description="Collect cash from customers on behalf of lenders."
      />
      {isEarlierPaymentsView(pathname, params) ? (
        <CmsReports />
      ) : (
        <Alert data-testid="cms-unavailable" severity="info">
          Cash collection is unavailable for this account.
        </Alert>
      )}
    </Stack>
  );
}

function CmsPage() {
  const { language } = useLanguage();
  const [params, setParams] = useSearchParams();
  const id = useId();
  if (params.get("tab") === "reports") return <Navigate to="/reports?service=cms" replace />;
  const tab = tabs.find((item) => item.value === params.get("tab"))?.value ?? "collect";
  return (
    <Stack data-testid="cms-screen" spacing={2}>
      <ServicePaymentHeader
        testId="cms-header"
        icon={<ServiceIcon name="payments" />}
        title="Cash collection"
        description="Collect cash from customers on behalf of lenders."
        navigation={
          <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
            <SegmentedTabs
              revealOptions
              testId="cms-navigation"
              label="Cash collection"
              value={tab}
              onChange={(value) => setParams(value === "collect" ? {} : { tab: value })}
              tabs={tabs.map((item) => ({
                ...item,
                label: item.value === "pickup" ? pickupMessages[language].title : item.label,
                id: id + item.value,
                panelId: id,
              }))}
            />
            {tab !== "collect" && (
              <Button testId="cms-reports-link" component={Link} to="/reports?service=cms">
                All reports
              </Button>
            )}
          </Stack>
        }
      />
      <Box
        data-testid="cms-tab-panel"
        id={id}
        role="tabpanel"
        aria-labelledby={id + tab}
        sx={{ minWidth: 0 }}
      >
        <Box hidden={tab !== "collect"}>
          <Collect active={tab === "collect"} />
        </Box>
        <CashPickup active={tab === "pickup"} />
        {tab === "today" && <CmsReports />}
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
