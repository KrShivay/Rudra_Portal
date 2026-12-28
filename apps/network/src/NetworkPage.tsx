import { useId, useState } from "react";
import { Link, useSearchParams, useLocation } from "react-router-dom";
import { ServicePageLayout } from "@rd/history";
import { isEarlierPaymentsView, useServiceOff, useLanguage, useSession } from "@rd/platform";
import {
  Alert,
  Button,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  Stack,
  Typography,
} from "@rd/ui";
import { SendTransfer } from "./SendTransfer";
import { TransferHistory } from "./TransferHistory";
import { networkMessages } from "./messages";

const tabs = [
  { value: "credit", label: "Credit to network" },
  { value: "inter_network", label: "Inter-network transfer" },
] as const;

export function Component() {
  const session = useSession();
  const off = useServiceOff();
  const { pathname } = useLocation();
  const { language } = useLanguage();
  const msg = networkMessages[language];
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get("tab");
  const tab =
    requestedTab === "inter_network" || requestedTab === "reversal" ? requestedTab : "credit";
  const id = useId();
  const [locked, setLocked] = useState(false);

  if (session.status === "loading")
    return (
      <Typography data-testid="network-loading" role="status">
        Loading network transfers…
      </Typography>
    );
  if (
    off ||
    session.status !== "active" ||
    !session.agent.entitlements.some((item) => item.enabled && item.serviceCode === "network")
  ) {
    if (session.status === "active" && isEarlierPaymentsView(pathname, params))
      return (
        <Stack spacing={2} data-testid="network-earlier">
          <SegmentedTabs
            testId="network"
            revealOptions
            label="Network transfers"
            value={tab}
            onChange={(value) => setParams({ view: "history", tab: value })}
            tabs={[...tabs, { value: "reversal", label: msg.reversal } as const].map((item) => ({
              ...item,
              id: id + item.value,
              panelId: id,
            }))}
          />
          <Stack id={id} role="tabpanel" aria-labelledby={id + tab} sx={{ minWidth: 0 }}>
            <TransferHistory
              key={tab}
              kind={tab}
              receivedOnly={session.agent.role !== "distributor" && tab !== "reversal"}
            />
          </Stack>
        </Stack>
      );
    return (
      <Alert data-testid="network-unavailable" severity="info">
        Network transfers are unavailable for this account.
      </Alert>
    );
  }
  const canSend = session.agent.role === "distributor";
  const allTabs = [...tabs, { value: "reversal", label: msg.reversal } as const];

  return (
    <Stack spacing={2} data-testid="network-screen">
      <ServicePaymentHeader
        testId="network-header"
        icon={<ServiceIcon name="hub" />}
        title="Network transfers"
        description={
          canSend
            ? "Send wallet credit to your network or to another network."
            : "See wallet credits received from your network."
        }
        navigation={
          <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
            <Button
              data-testid="network-consent-link"
              component={Link}
              to="/profile#network-credit-consent"
            >
              Credit consent
            </Button>
            <SegmentedTabs
              testId="network"
              revealOptions
              label="Network transfers"
              value={tab}
              onChange={(value) => {
                if (!locked) setParams(value === "credit" ? {} : { tab: value });
              }}
              tabs={allTabs.map((item) => ({
                ...item,
                id: id + item.value,
                panelId: id,
                disabled: locked && item.value !== tab,
              }))}
            />
          </Stack>
        }
      />
      <Stack id={id} role="tabpanel" aria-labelledby={id + tab} spacing={2} sx={{ minWidth: 0 }}>
        {canSend && (
          <SendTransfer
            key={tab}
            kind={tab}
            setLocked={setLocked}
            frame={(form, preview) => (
              <ServicePageLayout
                recentLimit={0}
                showContext={Boolean(preview)}
                payment={{ preview }}
                form={form}
              />
            )}
          />
        )}
        <TransferHistory
          key={`history-${tab}`}
          kind={tab}
          receivedOnly={!canSend && tab !== "reversal"}
        />
      </Stack>
    </Stack>
  );
}
