import { useId, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ServicePageLayout } from "@rd/history";
import { useSession } from "@rd/platform";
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

const tabs = [
  { value: "credit", label: "Credit to network" },
  { value: "inter_network", label: "Inter-network transfer" },
] as const;

export function Component() {
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "inter_network" ? "inter_network" : "credit";
  const id = useId();
  const [locked, setLocked] = useState(false);

  if (session.status === "loading")
    return <Typography role="status">Loading network transfers…</Typography>;
  if (
    session.status !== "active" ||
    !session.agent.entitlements.some((item) => item.enabled && item.serviceCode === "network")
  )
    return <Alert severity="info">Network transfers are unavailable for this account.</Alert>;
  const canSend = session.agent.role === "distributor";

  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="hub" />}
        title="Network transfers"
        description={
          canSend
            ? "Send wallet credit to your network or to another network."
            : "See wallet credits received from your network."
        }
        wrapNavigation
        navigation={
          <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
            <Button component={Link} to="/profile#network-credit-consent">
              Credit consent
            </Button>
            <SegmentedTabs
              revealOptions
              label="Network transfers"
              value={tab}
              onChange={(value) => {
                if (!locked) setParams(value === "credit" ? {} : { tab: value });
              }}
              tabs={tabs.map((item) => ({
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
        <TransferHistory key={tab} kind={tab} receivedOnly={!canSend} />
      </Stack>
    </Stack>
  );
}
